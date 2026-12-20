import 'dotenv/config';
import {loadState,saveState,log} from './store.js';
import {fetchFindings} from './sonar.js';
import {eligible} from './policy.js';
import {askTirion} from './tirion.js';
import {withWorktree} from './worktree.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {runOmegaCycle,runOmegaSpecialist} from './omega.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {WorkItem} from './types.js';
const limit=Number(process.env.MAX_ISSUES_PER_RUN||5);
const exec=promisify(execFile);
async function verify(repo:string){
 const pkg=JSON.parse(await (await import('node:fs/promises')).readFile(`${repo}/package.json`,'utf8').catch(()=>'{"scripts":{}}')) as {scripts?:Record<string,string>};
 const script=process.env.TEST_COMMAND|| (pkg.scripts?.test && pkg.scripts.test!=='echo \\\"Error: no test specified\\\" && exit 1'?'npm test':undefined);
 if(script){const [bin,...args]=script.split(' ');await exec(bin,args,{cwd:repo,timeout:300000,maxBuffer:4*1024*1024})}
 const scanner=process.env.SONAR_SCANNER;
 if(!scanner) throw new Error('Set SONAR_SCANNER to run analysis on the isolated proposal before acceptance');
 const verificationMode=process.env.SONAR_VERIFICATION_MODE||'branch';
 if(verificationMode!=='branch'&&verificationMode!=='main') throw new Error('SONAR_VERIFICATION_MODE must be branch or main');
 const args=['-Dsonar.projectKey='+process.env.SONAR_PROJECT_KEY,'-Dsonar.host.url='+process.env.SONAR_URL,'-Dsonar.organization='+process.env.SONAR_ORGANIZATION,...(verificationMode==='branch'?['-Dsonar.branch.name='+process.env.PROPOSAL_BRANCH]:[]),'-Dsonar.sources=src','-Dsonar.working.directory='+join(tmpdir(),`safe-sonar-analysis-${Date.now()}`),'-Dsonar.qualitygate.wait=true'];
 await exec(scanner,args,{cwd:repo,timeout:600000,maxBuffer:4*1024*1024,env:{...process.env,SONAR_TOKEN:process.env.SONAR_TOKEN}});
 const {fetchQualityGateForBranch}=await import('./sonar.js');
 const gate=verificationMode==='branch'?await fetchQualityGateForBranch(process.env.PROPOSAL_BRANCH||''):await (await import('./sonar.js')).fetchQualityGate(); if(gate!=='OK') throw new Error(`SonarQube quality gate is ${gate}`);
 return {tests:script??'no test command configured',qualityGate:gate,sonarVerificationMode:verificationMode};
}
function parseSpecialistJson(raw:string,role:string):{decision:string;rationale?:string;concerns?:string[]}{
 const start=raw.indexOf('{'),end=raw.lastIndexOf('}');
 if(start<0||end<start)throw new Error(`${role} specialist returned no JSON decision`);
 const value=JSON.parse(raw.slice(start,end+1)) as {decision?:unknown;rationale?:unknown;concerns?:unknown};
 if(typeof value.decision!=='string')throw new Error(`${role} specialist returned an invalid decision`);
 return {decision:value.decision,rationale:typeof value.rationale==='string'?value.rationale:undefined,concerns:Array.isArray(value.concerns)?value.concerns.filter((x):x is string=>typeof x==='string'):undefined};
}
async function cycle(){
 const state=await loadState();
 state.cycle++;
 const findings=await fetchFindings();
 state.lastScan=new Date().toISOString();
 await log('scan_complete',{cycle:state.cycle,count:findings.length});
 for(const f of findings.filter(eligible).slice(0,limit)){
  if(state.items[f.key])continue;
  const item:WorkItem={finding:f,status:'working',updatedAt:new Date().toISOString()};
  state.items[f.key]=item;
  await saveState(state);
  await log('finding_claimed',{key:f.key,rule:f.rule});
  try{
   const repo=process.env.TARGET_REPO||'.';
   const triageText=await runOmegaSpecialist('triage',`You are the risk-triage specialist in a code-quality repair workflow. Inspect the repository and this Sonar finding. Do not edit files, run commands, suppress rules, or change configuration. Skip anything security-sensitive or still ambiguous after inspecting surrounding code. Proceed when the code makes one minimal correction clear, including when a parameter name and use establish the intended comparison. Return exactly one JSON object: {"decision":"proceed"|"skip","rationale":"short reason"}. Finding: ${JSON.stringify(f)}`,repo);
   const triage=parseSpecialistJson(triageText,'triage');
   await log('omega_specialist_result',{role:'triage',key:f.key,decision:triage.decision,rationale:triage.rationale});
   if(triage.decision!=='proceed'){
    item.status='rejected';item.report=`Omega triage skipped this finding: ${triage.rationale||'no rationale returned'}`;item.updatedAt=new Date().toISOString();
    await log('triage_skipped',{key:f.key,rationale:triage.rationale});
    await saveState(state);
    continue;
   }
   const result=await withWorktree(repo,f.key,async path=>{
    const report=await askTirion(f,path);
    const branch=(await exec('git',['branch','--show-current'],{cwd:path})).stdout.trim();
    process.env.PROPOSAL_BRANCH=branch;
    const reviewText=await runOmegaSpecialist('review',`You are the independent review specialist. Review the current working-tree diff for this Sonar finding. Do not edit files or run commands. Check that the diff fixes the reported problem, adds no suppression or quality-gate change, and contains no unrelated edits. Return exactly one JSON object: {"decision":"approve"|"reject","rationale":"short reason","concerns":["..."]}. Finding: ${JSON.stringify(f)}`,path);
    const review=parseSpecialistJson(reviewText,'review');
    await log('omega_specialist_result',{role:'review',key:f.key,decision:review.decision,rationale:review.rationale,concerns:review.concerns});
    if(review.decision!=='approve')throw new Error(`Omega review rejected the proposal: ${review.rationale||review.concerns?.join('; ')||'no rationale returned'}`);
    const checks=await verify(path);
    return {report,triage,review,checks,branch};
   });
   item.report=`Triage: ${result.value.triage.rationale||'approved'}\nReview: ${result.value.review.rationale||'approved'}\n\n${result.value.report}`;
   item.branch=result.value.branch;
   item.status=result.diff?'needs_review':'rejected';
   item.updatedAt=new Date().toISOString();
   await log('proposal_verified',{key:f.key,branch:item.branch,checks:result.value.checks,review:result.value.review.rationale,patch:result.proposal,hasDiff:!!result.diff});
  }catch(e){
   item.status='rejected';item.report=String(e);item.updatedAt=new Date().toISOString();
   await log('proposal_failed',{key:f.key,error:String(e)});
  }
  await saveState(state);
 }
 await saveState(state);
 const summary={cycle:state.cycle,scanned:findings.length,eligible:findings.filter(eligible).length};
 console.log(`Cycle ${summary.cycle}: scanned ${summary.scanned}; eligible ${summary.eligible}`);
 return summary;
}
const command=process.argv[2]||'run';
if(command==='scan') await runOmegaCycle(cycle);
else if(command==='report'){const s=await loadState();console.log(JSON.stringify({lastScan:s.lastScan,cycle:s.cycle,summary:Object.values(s.items).reduce((a,i)=>(a[i.status]=(a[i.status]||0)+1,a),{} as Record<string,number>),items:Object.values(s.items)},null,2))}
else if(command==='run'){console.log('Safe SonarQube worker started with Omega durable workflow checkpoints.');while(true){try{await runOmegaCycle(cycle)}catch(e){console.error(e);await log('cycle_error',{error:String(e)})}await new Promise(r=>setTimeout(r,Number(process.env.POLL_INTERVAL_MINUTES||15)*60_000))}}
else throw new Error('Usage: start | scan | report');
