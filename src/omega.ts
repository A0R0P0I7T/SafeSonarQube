import {AgentWorkflowRunner,OmegaRuntime,ToolRegistry,FileOmegaDurableTaskJournalStore} from '@future-agi/omega-core';
import {defineWorkflow,inputStep,toolStep,outputStep} from '@future-agi/omega-core/framework';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {dirname} from 'node:path';
import type {JsonObject,ToolDefinition} from '@future-agi/omega-core';
import {mkdir as makeDir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const checkpointPath='.omega/nightshift-checkpoint.json';
type Saved={workflowRunId:string;checkpoint:unknown};
export async function runOmegaCycle(cycle:()=>Promise<unknown>){
 await makeDir('.omega/journal',{recursive:true});
 const saved=await readFile(checkpointPath,'utf8').then(x=>JSON.parse(x) as Saved).catch(()=>undefined);
 const runId=saved?.workflowRunId??`nightshift-${randomUUID()}`;
 const journal={store:new FileOmegaDurableTaskJournalStore('.omega/journal/tools.jsonl'),runId};
 const tool:ToolDefinition<JsonObject,JsonObject>={name:'nightshift_cycle',description:'Run one deterministic SonarQube scan, safe triage, isolated Tirion proposal, and verification cycle.',inputSchema:{type:'object',properties:{},additionalProperties:false},mutating:true,execute:async()=>await cycle() as JsonObject};
 const wf=defineWorkflow({id:'safe-sonarqube-nightshift',name:'Safe SonarQube Night Shift',description:'Durable scan, triage, fix proposal and verification cycle.',version:'1.0.0',steps:[inputStep(),toolStep('run_cycle',tool),outputStep('result',{inputFrom:'nodes.run_cycle.content'})]}).workflow;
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
