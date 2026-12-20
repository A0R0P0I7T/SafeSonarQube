import {AgentWorkflowRunner,OmegaRuntime,ToolRegistry,FileOmegaDurableTaskJournalStore} from '@future-agi/omega-core';
import {defineWorkflow,inputStep,toolStep,outputStep} from '@future-agi/omega-core/framework';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {dirname} from 'node:path';
import type {JsonObject,ToolDefinition} from '@future-agi/omega-core';
import {mkdir as makeDir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';

const checkpointPath='.omega/nightshift-checkpoint.json';
type Saved={workflowRunId:string;checkpoint:unknown};
type SubagentEnvelope={status?:string;result?:{status?:string;stdout?:string;stderr?:string;exitCode?:number}};

/** Run a bounded Tirion-backed specialist through Omega's durable CLI subagent runner. */
export async function runOmegaSpecialist(role:string,task:string,workspace:string):Promise<string>{
 const omega=process.env.OMEGA_BIN||'omega';
 const tirion=process.env.TIRION_BIN||'tirion';
 const store=resolve('.omega/subagent-sessions.json');
 const args=['subagent','run','--command',tirion,'--arg','--prompt','--arg','-','--cwd',workspace,'--task',task,'--store',store,'--json'];
 return await new Promise((resolveOutput,reject)=>{
  const child=spawn(omega,args,{cwd:process.cwd(),env:process.env,stdio:['ignore','pipe','pipe']});
  let stdout='',stderr='';
  const timer=setTimeout(()=>child.kill('SIGTERM'),300_000);
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data',chunk=>{stdout+=chunk;if(stdout.length>4*1024*1024)child.kill('SIGTERM')});
  child.stderr.on('data',chunk=>{stderr+=chunk;if(stderr.length>4*1024*1024)child.kill('SIGTERM')});
  child.on('error',error=>{clearTimeout(timer);reject(error)});
  child.on('close',code=>{
   clearTimeout(timer);
   if(code!==0){reject(new Error(`Omega ${role} subagent failed (${code}): ${stderr.slice(-2000)}`));return}
   try{
    const envelope=JSON.parse(stdout) as SubagentEnvelope;
    if(envelope.status!=='succeeded'||envelope.result?.status!=='succeeded'||envelope.result.exitCode!==0)throw new Error(envelope.result?.stderr||'subagent did not succeed');
    resolveOutput((envelope.result.stdout||'').trim());
   }catch(error){reject(new Error(`Invalid Omega ${role} subagent result: ${String(error)}; ${stderr.slice(-1000)}`))}
  });
 });
}

export async function runOmegaCycle(cycle:()=>Promise<unknown>){
 await makeDir('.omega/journal',{recursive:true});
 const saved=await readFile(checkpointPath,'utf8').then(x=>JSON.parse(x) as Saved).catch(()=>undefined);
 const runId=saved?.workflowRunId??`nightshift-${randomUUID()}`;
 const journal={store:new FileOmegaDurableTaskJournalStore('.omega/journal/tools.jsonl'),runId};
 const tool:ToolDefinition<JsonObject,JsonObject>={name:'nightshift_cycle',description:'Run an Omega-orchestrated SonarQube team cycle: risk triage specialist, Tirion code fixer, independent reviewer, then local test and Sonar quality-gate verification.',inputSchema:{type:'object',properties:{},additionalProperties:false},mutating:true,execute:async()=>await cycle() as JsonObject};
 const wf=defineWorkflow({id:'safe-sonarqube-nightshift',name:'Safe SonarQube Night Shift',description:'Durable cycle with Omega-delegated triage and review specialists, Tirion implementation, and independent checks.',version:'2.0.0',steps:[inputStep(),toolStep('omega_specialist_team_cycle',tool),outputStep('result',{inputFrom:'nodes.omega_specialist_team_cycle.content'})]}).workflow;
 const registry=new ToolRegistry(); registry.register(tool);
 const runtime=new OmegaRuntime({tools:registry,journal});
 const runner=new AgentWorkflowRunner({runtime,journal,maxSupersteps:8, durability:'sync',onCheckpoint:async(checkpoint,ctx)=>{
  await mkdir(dirname(checkpointPath),{recursive:true}); const tmp=checkpointPath+'.tmp';
  await writeFile(tmp,JSON.stringify({workflowRunId:ctx.workflowRunId,checkpoint})); await rename(tmp,checkpointPath);
 }});
 let result;
 try {if(!saved) throw new Error('no saved checkpoint');
  result=await runner.resume(wf,{input:{}},{checkpoint:saved.checkpoint as never});
 } catch {result=await runner.run(wf,{input:{}})}
 if(result.status!=='succeeded') {await rm(checkpointPath,{force:true}); throw new Error(`Omega workflow ended ${result.status}: ${JSON.stringify(result.steps)}`)}
 await rm(checkpointPath,{force:true}); return result.output;
}
