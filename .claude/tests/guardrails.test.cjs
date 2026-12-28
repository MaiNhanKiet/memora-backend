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
test('reject a business adapter that opens its own gRPC client',()=>{
 const rules=checkSource('apps/commerce-service/src/modules/production/work-orders/infrastructure/commerce-x.adapter.ts',"this.proxy = new ClientGrpcProxy({ url });").map(x=>x.rule);
 assert.deepEqual(rules,['outbound-grpc-must-use-shared-connection']);
 assert.equal(checkSource('apps/experience-service/src/modules/memory/x.module.ts',"ClientsModule.registerAsync([])").length,1);
});
test('allow the shared connection in libs and adapters that inject it',()=>{
 assert.equal(checkSource('libs/common/src/grpc/outbound-grpc-connection.ts',"this.proxy = new ClientGrpcProxy({ url });").length,0);
 assert.equal(checkSource('apps/commerce-service/src/modules/shared/order-milestones/infrastructure/commerce-order-milestones.adapter.ts',"constructor(private readonly commerce: OutboundGrpcConnection) {}").length,0);
});
test('reject an outbound adapter without the .adapter.ts name',()=>{
 assert.deepEqual(checkSource('apps/commerce-service/src/modules/ordering/x/infrastructure/grpc-operations-proofs.ts',"constructor(private readonly operations: OutboundGrpcConnection) {}").map(x=>x.rule),['outbound-adapter-naming']);
});
test('reject imports between the two commerce-service domain groups',()=>{
 const rule='commerce-domain-group-must-not-import-other-group';
 assert.deepEqual(checkSource('apps/commerce-service/src/legacy/ordering/x/application/a.ts',"import { W } from '../../../production/work-orders/application/w';").map(x=>x.rule),[rule]);
 assert.deepEqual(checkSource('apps/commerce-service/src/legacy/after-sales/x/application/a.ts',"import { O } from '../../../ordering/ordering-core/application/o';").map(x=>x.rule),[rule]);
 assert.equal(checkSource('apps/commerce-service/src/legacy/ordering/x/application/a.ts',"import { P } from '../../../pricing/pricing-core/application/p';").length,0);
 assert.equal(checkSource('apps/commerce-service/src/legacy/after-sales/x/application/a.ts',"import { F } from '../../../fulfillment/handover/application/f'; import { M } from '../../../shared/order-milestones/order-milestones.port';").length,0);
});
test('isolate V3 commerce domains from each other and from the old code',()=>{
 const rule='commerce-v3-domain-isolation';
 const from='apps/commerce-service/src/modules/pricing/price-lists/infrastructure/a.ts';
 assert.deepEqual(checkSource(from,"import { C } from '../../../catalog/templates/application/c';").map(x=>x.rule),[rule]);
 assert.deepEqual(checkSource(from,"import { C } from '../../../../legacy/pricing/pricing-core/application/c';").map(x=>x.rule),[rule]);
 assert.deepEqual(checkSource(from,"import { L } from '../../../../persistence/legacy-prisma/legacy-prisma.service';").map(x=>x.rule),[rule]);
 assert.deepEqual(checkSource('apps/commerce-service/src/modules/shared/price-book/a.ts',"import { C } from '../../catalog/templates/application/c';").map(x=>x.rule),[rule]);
 assert.equal(checkSource(from,"import { S } from '../../../shared/price-book/price-book'; import { P } from '../../../../persistence/prisma/prisma.service';").length,0);
 assert.equal(checkSource('apps/commerce-service/src/legacy/ordering/x/infrastructure/a.ts',"import { L } from '../../../../persistence/legacy-prisma/legacy-prisma.service';").length,0);
});
test('reject a shared library importing the legacy Prisma client',()=>{
 assert.equal(checkSource('libs/common/src/x.ts',"import { Prisma } from '../../../apps/commerce-service/generated/legacy/client';").length,1);
});
test('reject a Gateway client inside a feature folder',()=>{
 assert.deepEqual(checkSource('apps/api-gateway/src/modules/production/work-orders/clients/work-orders-grpc.client.ts',"export class C {}").map(x=>x.rule),['gateway-client-in-domain-clients']);
 assert.equal(checkSource('apps/api-gateway/src/modules/production/clients/work-orders-grpc.client.ts',"export class C {}").length,0);
});
test('reject @Roles with a role that is not a system role',()=>{
 assert.deepEqual(checkSource('apps/api-gateway/src/modules/ordering/x/controllers/a.controller.ts',"@Roles('STORE_MANAGER', 'STORE_STAFF')").map(x=>x.rule),['gateway-role-must-be-system-role']);
 assert.equal(checkSource('apps/api-gateway/src/modules/ordering/x/controllers/a.controller.ts',"@Roles('STORE_STAFF', 'MANAGER', 'ADMIN')").length,0);
});
test('module extractor handles imports and requires',()=>{
 assert.deepEqual(getImports("import x from 'x'; export {y} from 'y'; const z=require('z')"),['x','y','z']);
});
test('PreToolUse credential hook: env files ask, examples allow, keys deny',()=>{
 const script=path.join(root,'.claude/hooks/before-read-file.cjs');
 const run=file=>{const o=JSON.parse(execFileSync(process.execPath,[script],{input:JSON.stringify({tool_input:{file_path:file}}),encoding:'utf8'}));return o.hookSpecificOutput?.permissionDecision??'allow';};
 assert.equal(run('C:\\memora\\.env.example'),'allow');
 assert.equal(run('/memora/deploy/secrets/commerce.env.example'),'allow');
 assert.equal(run('C:\\memora\\.env'),'ask');
 assert.equal(run('C:\\memora\\.env.local'),'ask');
 assert.equal(run('/memora/deploy/secrets/gateway.env'),'ask');
 assert.equal(run('/memora/.secrets/token.txt'),'ask');
 assert.equal(run('/memora/src/app.ts'),'allow');
 assert.equal(run('/memora/keys/private.pem'),'deny');
 assert.equal(run('/memora/credentials.json'),'deny');
});
