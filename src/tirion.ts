import {spawn} from 'node:child_process';
import type {Finding} from './types.js';
export async function askTirion(f:Finding,cwd=process.env.TARGET_REPO||'.'):Promise<string>{
 const bin=process.env.TIRION_BIN||'tirion';
 const prompt=`Inspect the current repository for this SonarQube finding and propose the smallest safe fix. Do not edit generated/vendor files, do not weaken or suppress the rule, and do not change quality gate configuration. Finding ${f.key} (${f.rule}, ${f.severity}) at ${f.component}:${f.line??'?'}: ${f.message}. Run the relevant tests. Report changed files and test results. If uncertain, make no changes and explain.`;
 return new Promise((resolve,reject)=>{const p=spawn(bin,['--prompt',prompt],{cwd,stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',code=>code===0?resolve(out.trim()):reject(new Error(`Tirion exited ${code}: ${err}`)))})
}
