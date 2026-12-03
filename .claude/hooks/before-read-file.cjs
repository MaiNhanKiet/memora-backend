#!/usr/bin/env node
'use strict';
// Claude Code PreToolUse(Read|Edit|Write|MultiEdit) hook for credential paths.
// - env files (.env, .env.*, *.env): "ask" so the developer approves each access in the permission prompt.
// - private keys and credential JSON: always "deny".
// - *.example templates stay readable.
const fs=require('node:fs');
let input={};
try{input=JSON.parse(fs.readFileSync(0,'utf8')||'{}');}catch{}
const ti=input.tool_input||{};
const raw=typeof ti.file_path==='string'?ti.file_path:'';
const parts=raw.replace(/\\/g,'/').toLowerCase().split('/');
const base=parts[parts.length-1]||'';
const isExample=/\.example$/.test(base);
const deny=/\.(?:pem|key)$/.test(base)||['id_rsa','id_ed25519','credentials.json','secrets.json'].includes(base)||
             /^client_secret.*\.json$/.test(base);
const ask=!deny&&!isExample&&(base==='.env'||/^\.env\./.test(base)||/\.env$/.test(base)||parts.includes('.secrets'));
const out=deny?{hookSpecificOutput:{
 hookEventName:'PreToolUse',permissionDecision:'deny',
 permissionDecisionReason:'MEMORA: private keys and credential files are not available to the AI.'
}}:ask?{hookSpecificOutput:{
 hookEventName:'PreToolUse',permissionDecision:'ask',
 permissionDecisionReason:'MEMORA: this env file holds secrets. Approve only if you want Claude to read or change it.'
}}:{};
process.stdout.write(JSON.stringify(out)+'\n');
