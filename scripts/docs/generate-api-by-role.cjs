#!/usr/bin/env node
/* eslint-disable */
'use strict';
/**
 * Sinh docs/api/api-by-role.md: route Gateway theo role, suy ra từ code.
 * Dùng: node scripts/docs/generate-api-by-role.cjs [--check]
 *   --check: thoát mã 1 nếu file đã commit lỗi thời (bỏ qua dòng ngày).
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..', '..');
const GATEWAY_SRC = path.join(ROOT, 'apps', 'api-gateway', 'src');
const IAM_CONTRACTS = path.join(ROOT, 'libs', 'contracts', 'src', 'iam');
const PERMISSIONS_FILE = path.join(IAM_CONTRACTS, 'permissions.ts');
const LEGACY_PERMISSIONS_FILE = path.join(IAM_CONTRACTS, 'legacy-permissions.ts');
const OUT_FILE = path.join(ROOT, 'docs', 'api', 'api-by-role.md');
const CMD = 'npm run docs:api-by-role';
const DATE_PREFIX = 'Ngày sinh: ';

const HTTP = {
  Get: 'GET',
  Post: 'POST',
  Put: 'PUT',
  Patch: 'PATCH',
  Delete: 'DELETE',
  // Server-Sent Events are GET routes in Swagger.
  Sse: 'GET',
};
const KNOWN_IGNORED = new Set([
  'ApiTags', 'ApiOperation', 'ApiResponse', 'ApiSuccessResponse', 'ApiBearerAuth', 'ApiBody',
  'ApiParam', 'ApiQuery', 'ApiHeader', 'ApiConsumes', 'ApiProduces', 'ApiExcludeEndpoint',
  'ApiExtraModels', 'HttpCode', 'Header', 'Throttle', 'SkipThrottle', 'SuccessMessage',
  'SkipResponseTransform', 'UseInterceptors', 'UseFilters', 'UsePipes', 'AuthRateLimit',
  'BridgeRateLimit', 'Redirect', 'Version',
]);
const RBAC_DECORATORS = new Set(['Roles', 'RequirePermissions', 'RequireAnyPermissions']);
const ROLE_ORDER = ['CUSTOMER', 'STORE_STAFF', 'MANAGER', 'JEWELER', 'DELIVERY_STAFF', 'ADMIN'];

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith('.controller.ts')) acc.push(p);
  }
  return acc;
}

function parse(file) {
  return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

/** Giá trị chuỗi tĩnh của biểu thức, hoặc undefined. */
function strOf(node, consts) {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isPropertyAccessExpression(node) && node.expression.getText() === 'PERMISSIONS') {
    // Tên lạ là undefined: route đó vào mục "chưa phân loại".
    return permissionCodes()[node.name.text];
  }
  if (ts.isIdentifier(node) && consts.has(node.text)) return consts.get(node.text);
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) {
    return strOf(node.expression, consts);
  }
  return undefined;
}

/** Danh sách chuỗi từ các đối số (hỗ trợ spread của mảng hằng). Trả null nếu không giải được. */
function strList(args, consts) {
  const out = [];
  for (const a of args) {
    if (ts.isSpreadElement(a)) {
      const inner = a.expression;
      if (ts.isArrayLiteralExpression(inner)) {
        const r = strList(inner.elements, consts);
        if (!r) return null;
        out.push(...r);
        continue;
      }
      return null;
    }
    const v = strOf(a, consts);
    if (v === undefined) return null;
    out.push(v);
  }
  return out;
}

function decoratorsOf(node) {
  const decs = ts.canHaveDecorators(node) ? ts.getDecorators(node) || [] : [];
  return decs.map((d) => {
    const e = d.expression;
    if (ts.isCallExpression(e)) return { name: e.expression.getText(), args: [...e.arguments] };
    return { name: e.getText(), args: [] };
  });
}

function collectConsts(sf) {
  const consts = new Map();
  consts.objects = new Map();
  sf.forEachChild((n) => {
    if (ts.isVariableStatement(n)) {
      for (const d of n.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer) {
          let init = d.initializer;
          while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
          if (ts.isObjectLiteralExpression(init)) consts.objects.set(d.name.text, init);
          const v = strOf(d.initializer, consts);
          if (v !== undefined) consts.set(d.name.text, v);
        }
      }
    }
  });
  return consts;
}

/** Trích metadata auth từ danh sách decorator. */
function authOf(decs, consts, issues) {
  const r = {};
  for (const d of decs) {
    if (d.name === 'Public') r.public = true;
    else if (d.name === 'AllowGuest' || d.name === 'ApiAllowGuest') {
      let o = d.args[0];
      if (o && ts.isIdentifier(o) && consts.objects.has(o.text)) o = consts.objects.get(o.text);
      const g = { session: false, verified: false, claims: false };
      if (o && ts.isObjectLiteralExpression(o)) {
        for (const p of o.properties) {
          if (ts.isPropertyAssignment(p) && p.name.getText() in g) {
            g[p.name.getText()] = p.initializer.kind === ts.SyntaxKind.TrueKeyword;
          }
        }
      } else if (o) issues.push('AllowGuest với đối số không phân tích được');
      r.guest = g;
    } else if (d.name === 'Roles') {
      const l = strList(d.args, consts);
      if (l === null) issues.push('@Roles không phân tích được'); else r.roles = l;
    } else if (d.name === 'RequirePermissions') {
      const l = strList(d.args, consts);
      if (l === null) issues.push('@RequirePermissions không phân tích được'); else r.all = l;
    } else if (d.name === 'RequireAnyPermissions') {
      const l = strList(d.args, consts);
      if (l === null) issues.push('@RequireAnyPermissions không phân tích được'); else r.any = l;
    } else if (!HTTP[d.name] && d.name !== 'Controller' && !KNOWN_IGNORED.has(d.name)) {
      // decorator khác: chỉ ghi nhận nếu có vẻ ảnh hưởng auth/guard
      if (d.name === 'UseGuards') r.useGuards = d.args.map((a) => a.getText()).join(', ');
    }
  }
  return r;
}

function joinPath(...parts) {
  const segs = parts.flatMap((p) => String(p || '').split('/')).filter(Boolean);
  return '/' + segs.join('/');
}

/** Object literal của `const <name> = { … }` (bỏ qua `as const`, `satisfies`). */
function objectConst(file, name) {
  const object = collectConsts(parse(file)).objects.get(name);
  if (!object) throw new Error(`Không đọc được ${name} trong ${path.relative(ROOT, file)}`);
  return object.properties
    .filter((p) => ts.isPropertyAssignment(p))
    .map((p) => [p.name.getText().replace(/['"]/g, ''), p.initializer]);
}

let codesByName;
/** Tên trong `PERMISSIONS` (V3 và tên cũ tạm giữ) -> mã quyền V3. */
function permissionCodes() {
  codesByName ??= Object.fromEntries(
    [
      ...objectConst(LEGACY_PERMISSIONS_FILE, 'LEGACY_PERMISSIONS'),
      ...objectConst(PERMISSIONS_FILE, 'V3_PERMISSIONS'),
    ].map(([name, value]) => [name, value.text]),
  );
  return codesByName;
}

function loadRbac() {
  return Object.fromEntries(
    objectConst(PERMISSIONS_FILE, 'SYSTEM_ROLE_PERMISSIONS').map(([role, list]) => [
      role,
      list.elements.map((e) => e.text),
    ]),
  );
}

function extractRoutes() {
  const routes = [];
  for (const file of walk(GATEWAY_SRC).sort()) {
    const sf = parse(file);
    const consts = collectConsts(sf);
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    sf.forEachChild((cls) => {
      if (!ts.isClassDeclaration(cls)) return;
      const cdecs = decoratorsOf(cls);
      const ctrl = cdecs.find((d) => d.name === 'Controller');
      if (!ctrl) return;
      const prefix = ctrl.args[0] ? strOf(ctrl.args[0], consts) ?? '' : '';
      const classIssues = [];
      const classAuth = authOf(cdecs, consts, classIssues);
      for (const m of cls.members) {
        if (!ts.isMethodDeclaration(m)) continue;
        const mdecs = decoratorsOf(m);
        const http = mdecs.filter((d) => HTTP[d.name]);
        if (http.length === 0) continue;
        const issues = [...classIssues];
        const mAuth = authOf(mdecs, consts, issues);
        // method ghi đè class theo từng key (getAllAndOverride)
        const eff = {};
        for (const k of ['public', 'guest', 'roles', 'all', 'any', 'useGuards']) {
          eff[k] = mAuth[k] !== undefined ? mAuth[k] : classAuth[k];
        }
        for (const h of http) {
          const sub = h.args[0] ? strOf(h.args[0], consts) : '';
          if (sub === undefined) issues.push('đường dẫn route không phân tích được');
          routes.push({
            method: HTTP[h.name],
            path: joinPath(prefix, sub ?? ''),
            file: rel,
            handler: m.name.getText(),
            auth: eff,
            issues,
          });
        }
      }
    });
  }
  return routes;
}

const EXCLUDED_FROM_PREFIX = new Set(['GET /health/live', 'GET /health/ready']);

function classify(r, rbac) {
  const a = r.auth;
  const hasRbac = a.roles || a.all || a.any;
  const full = EXCLUDED_FROM_PREFIX.has(`${r.method} ${r.path}`) ? r.path : '/api/v1' + (r.path === '/' ? '' : r.path);
  r.full = full;
  const perms = [...(a.all || []), ...(a.any ? [`một trong: ${a.any.join(' | ')}`] : [])];
  r.check = perms.length ? perms.join(', ') : '';
  if (a.roles) r.check = (r.check ? r.check + '; ' : '') + `@Roles(${a.roles.join(', ')})`;
  if (r.issues.length) return { kind: 'unclassified', reason: r.issues.join('; ') };
  if (a.useGuards && !a.public) return { kind: 'unclassified', reason: `@UseGuards(${a.useGuards}) không rõ ngữ nghĩa` };
  if (a.public) {
    if (hasRbac) return { kind: 'unclassified', reason: '@Public kết hợp RBAC' };
    r.check = 'công khai';
    return { kind: 'public' };
  }
  if (a.guest && hasRbac) return { kind: 'unclassified', reason: '@AllowGuest kết hợp RBAC' };
  if (a.guest) {
    const k = [a.guest.session ? 'session' : null, a.guest.verified ? 'verified' : null, a.guest.claims ? 'chỉ email' : null].filter(Boolean).join(' + ');
    r.check = `khách (${k || 'không có'}) hoặc đã đăng nhập (chủ sở hữu)`;
    return { kind: 'guest' };
  }
  if (!hasRbac) {
    r.check = 'đăng nhập / chủ sở hữu';
    return { kind: 'any-user' };
  }
  const roles = ROLE_ORDER.filter((role) => {
    if (a.roles && !a.roles.includes(role)) return false;
    const rp = new Set(rbac[role] || []);
    if (a.all && !a.all.every((p) => rp.has(p))) return false;
    if (a.any && !a.any.some((p) => rp.has(p))) return false;
    return true;
  });
  return { kind: 'roles', roles };
}

const esc = (s) => String(s).replace(/\|/g, '\\|');
const cmp = (x, y) => (x.full < y.full ? -1 : x.full > y.full ? 1 : x.method < y.method ? -1 : x.method > y.method ? 1 : 0);

function table(list) {
  if (!list.length) return '_Không có route._\n';
  const lines = ['| Method | Route | Quyền kiểm tra | Controller |', '|---|---|---|---|'];
  for (const r of list.sort(cmp)) {
    lines.push(`| ${r.method} | \`${esc(r.full)}\` | ${esc(r.check)} | \`${r.file}\` |`);
  }
  return lines.join('\n') + '\n';
}

function render(routes, rbac, date) {
  const buckets = { public: [], guest: [], 'any-user': [], unclassified: [] };
  const byRole = Object.fromEntries(ROLE_ORDER.map((r) => [r, []]));
  for (const r of routes) {
    const c = classify(r, rbac);
    if (c.kind === 'roles') {
      if (c.roles.length === 0) { r.reason = 'không role nào thỏa quyền yêu cầu'; buckets.unclassified.push(r); }
      for (const role of c.roles) byRole[role].push(r);
    } else {
      if (c.reason) r.reason = c.reason;
      buckets[c.kind].push(r);
    }
  }
  const o = [];
  o.push('# API Gateway theo role');
  o.push('');
  o.push('> File này được SINH TỰ ĐỘNG từ code, không sửa tay.');
  o.push(`> Lệnh: \`${CMD}\` (kiểm tra lỗi thời: \`${CMD} -- --check\`)`);
  o.push(`> ${DATE_PREFIX}${date}`);
  o.push('');
  o.push('## Cách tính quyền');
  o.push('');
  o.push('- Quyền của role trên một route = quyền route yêu cầu ∩ quyền của role trong `SYSTEM_ROLE_PERMISSIONS` (`libs/contracts/src/iam/permissions.ts`). `@RequirePermissions` = cần đủ tất cả; `@RequireAnyPermissions` = cần một trong các quyền. Tên quyền cũ trong code được đổi sang mã V3 (`legacy-permissions.ts`).');
  o.push('- `@Roles(...)` thu hẹp thêm: role phải nằm trong danh sách VÀ có quyền. Decorator ở method ghi đè decorator cùng loại ở class.');
  o.push('- Route chỉ yêu cầu đăng nhập (không có quyền) nằm ở mục "Mọi user đã đăng nhập (service kiểm chủ sở hữu)", không lặp lại ở từng role; service sở hữu dữ liệu kiểm tra chủ sở hữu.');
  o.push('- Route `@AllowGuest` nhận khách (`X-Guest-Session` / `X-Guest-Access` đã xác minh) và cả user đã đăng nhập (Bearer). `chỉ email`: nhận cả khách mới xác minh email, dành cho hậu mãi.');
  o.push('- Route `@Public` không cần xác thực. Prefix toàn cục `/api/v1`, trừ `GET /health/live` và `GET /health/ready`.');
  o.push('- Một route có thể xuất hiện ở nhiều role nếu nhiều role cùng thỏa quyền; tổng theo role vì vậy lớn hơn số route phân biệt.');
  o.push('');
  o.push('## Tổng hợp');
  o.push('');
  o.push('| Đối tượng | Số route |');
  o.push('|---|---|');
  o.push(`| Tổng route phân biệt | ${routes.length} |`);
  o.push(`| Public | ${buckets.public.length} |`);
  o.push(`| Khách vãng lai | ${buckets.guest.length} |`);
  o.push(`| Mọi user đã đăng nhập | ${buckets['any-user'].length} |`);
  for (const role of ROLE_ORDER) o.push(`| ${role} (chỉ route có quyền riêng) | ${byRole[role].length} |`);
  o.push(`| Chưa phân loại | ${buckets.unclassified.length} |`);
  o.push('');
  o.push('## Public');
  o.push('');
  o.push(table(buckets.public));
  o.push('## Khách vãng lai (guest session / verified guest)');
  o.push('');
  o.push(table(buckets.guest));
  o.push('## Mọi user đã đăng nhập (service kiểm chủ sở hữu)');
  o.push('');
  o.push(table(buckets['any-user']));
  for (const role of ROLE_ORDER) {
    o.push(`## ${role}`);
    o.push('');
    o.push(table(byRole[role]));
  }
  o.push('## Route chưa phân loại');
  o.push('');
  if (!buckets.unclassified.length) o.push('_Không có._');
  else {
    o.push('| Method | Route | Lý do | Controller |');
    o.push('|---|---|---|---|');
    for (const r of buckets.unclassified.sort(cmp)) o.push(`| ${r.method} | \`${esc(r.full)}\` | ${esc(r.reason)} | \`${r.file}\` |`);
  }
  o.push('');
  return o.join('\n');
}

function main() {
  const check = process.argv.includes('--check');
  const rbac = loadRbac();
  const routes = extractRoutes();
  const dup = new Set();
  for (const r of routes) {
    classify(r, rbac);
    const k = `${r.method} ${r.full}`;
    if (dup.has(k)) console.warn(`cảnh báo: route trùng ${k}`);
    dup.add(k);
  }
  const date = new Date().toISOString().slice(0, 10);
  const content = render(routes, rbac, date);
  if (check) {
    const strip = (s) => s.replace(/\r\n/g, '\n').split('\n').filter((l) => !l.startsWith('> ' + DATE_PREFIX)).join('\n');
    const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : '';
    if (strip(existing) !== strip(content)) {
      console.error(`docs/api/api-by-role.md đã lỗi thời. Chạy: ${CMD}`);
      process.exit(1);
    }
    console.log('api-by-role.md up to date');
    return;
  }
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, content);
  console.log(`wrote ${path.relative(ROOT, OUT_FILE)}: ${routes.length} routes`);
}

main();
