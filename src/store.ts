import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import type {State} from './types.js';
const path='data/state.json';
export async function loadState():Promise<State>{try{return JSON.parse(await readFile(path,'utf8')) as State}catch{return {schema:1,cycle:0,items:{}}}}
export async function saveState(s:State){await mkdir(dirname(path),{recursive:true});const tmp=path+'.tmp';await writeFile(tmp,JSON.stringify(s,null,2));await writeFile(path,await readFile(tmp));}
export async function log(event:string,detail:Record<string,unknown>={}){await mkdir('runs',{recursive:true});await appendFile(`runs/${new Date().toISOString().slice(0,10)}.jsonl`,JSON.stringify({at:new Date().toISOString(),event,...detail})+'\n')}
