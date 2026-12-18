import 'dotenv/config';
import {loadState,saveState,log} from './store.js';
import {fetchFindings} from './sonar.js';
import {eligible} from './policy.js';
import {askTirion} from './tirion.js';
import type {WorkItem} from './types.js';
const limit=Number(process.env.MAX_ISSUES_PER_RUN||5);
async function cycle(){const state=await loadState();state.cycle++;const findings=await fetchFindings();state.lastScan=new Date().toISOString();await log('scan_complete',{cycle:state.cycle,count:findings.length});
 for(const f of findings.filter(eligible).slice(0,limit)){if(state.items[f.key]?.status==='proposed')continue;const item:WorkItem={finding:f,status:'working',updatedAt:new Date().toISOString()};state.items[f.key]=item;await saveState(state);await log('finding_claimed',{key:f.key,rule:f.rule});try{item.report=await askTirion(f);item.status='needs_review';item.updatedAt=new Date().toISOString();await log('proposal_ready',{key:f.key,report:item.report});}catch(e){item.status='rejected';item.report=String(e);await log('proposal_failed',{key:f.key,error:String(e)});}await saveState(state)}
 await saveState(state);console.log(`Cycle ${state.cycle}: scanned ${findings.length}; eligible ${findings.filter(eligible).length}`)}
const command=process.argv[2]||'run';
if(command==='scan') await cycle();
else if(command==='report'){const s=await loadState();console.log(JSON.stringify({lastScan:s.lastScan,cycle:s.cycle,summary:Object.values(s.items).reduce((a,i)=>(a[i.status]=(a[i.status]||0)+1,a),{} as Record<string,number>),items:Object.values(s.items)},null,2))}
else if(command==='run'){console.log('Safe SonarQube worker started; interruption is safe because state is checkpointed.');while(true){try{await cycle()}catch(e){console.error(e);await log('cycle_error',{error:String(e)})}await new Promise(r=>setTimeout(r,Number(process.env.POLL_INTERVAL_MINUTES||15)*60_000))}}
else throw new Error('Usage: start | scan | report');
