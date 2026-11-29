'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {checkSource,getImports}=require('../scripts/check-boundaries.cjs');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');

test('valid Gateway client import',()=>{
 assert.equal(checkSource('apps/api-gateway/src/modules/iam/clients/x.ts',"import { X } from '@app/contracts';").length,0);
});
test('reject Gateway importing Prisma directly',()=>{
 assert.equal(checkSource('apps/api-gateway/src/modules/iam/auth/controllers/a.ts',"import { PrismaClient } from '@prisma/client';").length,1);
});
test('reject Gateway crossing relative IAM service boundary',()=>{
 assert.equal(checkSource('apps/api-gateway/src/modules/iam/c.ts',"import { Foo } from '../../../../iam-service/src/foo';").length,1);
});
test('reject generic Auth importing Prisma',()=>{
 assert.equal(checkSource('libs/auth/authorization/src/x.ts',"import { Prisma } from '@prisma/client';").length,1);
});
test('reject contract importing service implementation',()=>{
 assert.equal(checkSource('libs/contracts/src/iam/foo.ts',"export { Foo } from 'apps/iam-service/src/foo';").length,1);
});
test('ignore spec sources so fixtures can model violations',()=>{
 assert.equal(checkSource('libs/auth/authorization/src/foo.spec.ts',"import { Prisma } from '@prisma/client';").length,0);
});
test('module extractor handles imports and requires',()=>{
 assert.deepEqual(getImports("import x from 'x'; export {y} from 'y'; const z=require('z')"),['x','y','z']);
});
test('PreToolUse credential hook: env files ask, examples allow, keys deny',()=>{
 const script=path.join(root,'.claude/hooks/before-read-file.cjs');
 const run=file=>{const o=JSON.parse(execFileSync(process.execPath,[script],{input:JSON.stringify({tool_input:{file_path:file}}),encoding:'utf8'}));return o.hookSpecificOutput?.permissionDecision??'allow';};
 assert.equal(run('C:\\memora\\.env.example'),'allow');
 assert.equal(run('/memora/deploy/secrets/operations.env.example'),'allow');
 assert.equal(run('C:\\memora\\.env'),'ask');
 assert.equal(run('C:\\memora\\.env.local'),'ask');
 assert.equal(run('/memora/deploy/secrets/gateway.env'),'ask');
 assert.equal(run('/memora/.secrets/token.txt'),'ask');
 assert.equal(run('/memora/src/app.ts'),'allow');
 assert.equal(run('/memora/keys/private.pem'),'deny');
 assert.equal(run('/memora/credentials.json'),'deny');
});
