import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,mkdir,writeFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const exec=promisify(execFile);
export async function withWorktree<T>(repo:string,key:string,fn:(path:string)=>Promise<T>):Promise<{value:T;diff:string;proposal:string}>{
 const root=resolve(repo); const git=(...args:string[])=>exec('git',args,{cwd:root,maxBuffer:8*1024*1024});
 await git('rev-parse','--is-inside-work-tree');
 const branch=`safe-sonar/${key.replace(/[^a-zA-Z0-9_-]/g,'-')}-${Date.now()}`;
 const dir=await mkdtemp(join(tmpdir(),'safe-sonar-')); await rm(dir,{recursive:true,force:true});
 const proposal=resolve('proposals',branch.replace('/','-')); await mkdir('proposals',{recursive:true});
 try { await git('worktree','add','-b',branch,dir,'HEAD');
  await symlink(join(root,'node_modules'),join(dir,'node_modules'),'dir').catch(()=>{});
  let value:T;
  try { value=await fn(dir); }
  catch(error) {
   await exec('git',['add','-N','.'],{cwd:dir}).catch(()=>{});
   const {stdout:diff}=await exec('git',['diff','HEAD','--binary','--',':(exclude)node_modules',':(exclude).scannerwork'],{cwd:dir,maxBuffer:8*1024*1024}).catch(()=>({stdout:''}));
   if(diff) await writeFile(proposal+'.patch',diff).catch(()=>{});
   throw error;
  }
  await exec('git',['add','-N','.'],{cwd:dir}).catch(()=>{});
  const {stdout:diff}=await exec('git',['diff','HEAD','--binary','--',':(exclude)node_modules',':(exclude).scannerwork'],{cwd:dir,maxBuffer:8*1024*1024});
  await writeFile(proposal+'.patch',diff); return {value,diff,proposal:proposal+'.patch'};
 } finally {await exec('git',['worktree','remove','--force',dir],{cwd:root}).catch(()=>{}); await rm(dir,{recursive:true,force:true});}
}
