import type {Finding} from './types.js';
const base=process.env.SONAR_URL, token=process.env.SONAR_TOKEN, project=process.env.SONAR_PROJECT_KEY;
export async function fetchFindings():Promise<Finding[]>{
 if(!base||!token||!project) throw new Error('Set SONAR_URL, SONAR_TOKEN and SONAR_PROJECT_KEY in .env');
 const q=new URLSearchParams({componentKeys:project, types:'BUG,CODE_SMELL,VULNERABILITY', statuses:'OPEN,REOPENED', ps:'100'});
 if(process.env.SONAR_ORGANIZATION)q.set('organization',process.env.SONAR_ORGANIZATION);
 const res=await fetch(`${base.replace(/\/$/,'')}/api/issues/search?${q}`,{headers:{Authorization:`Bearer ${token}`}});
 if(!res.ok)throw new Error(`SonarQube API ${res.status}: ${await res.text()}`);
 const body=await res.json() as {issues?:Array<Record<string,unknown>>};
 return (body.issues??[]).map(i=>({key:String(i.key),rule:String(i.rule),severity:String(i.severity),component:String(i.component),line:typeof i.line==='number'?i.line:undefined,message:String(i.message),type:String(i.type)}));
}
export async function fetchQualityGate():Promise<string>{
 if(!base||!token||!project) throw new Error('Set SonarQube settings in .env');
 const q=new URLSearchParams({projectKey:project});
 const res=await fetch(`${base.replace(/\/$/,'')}/api/qualitygates/project_status?${q}`,{headers:{Authorization:`Bearer ${token}`}});
 if(!res.ok) throw new Error(`SonarQube quality gate API ${res.status}`);
 const body=await res.json() as {projectStatus?:{status?:string}};
 return body.projectStatus?.status??'UNKNOWN';
}
export async function fetchQualityGateForBranch(branch:string):Promise<string>{
 if(!base||!token||!project) throw new Error('Set SonarQube settings in .env');
 const q=new URLSearchParams({projectKey:project,branch});
 const res=await fetch(`${base.replace(/\/$/,'')}/api/qualitygates/project_status?${q}`,{headers:{Authorization:`Bearer ${token}`}});
 if(!res.ok) throw new Error(`SonarQube branch quality gate API ${res.status}`);
 const body=await res.json() as {projectStatus?:{status?:string}}; return body.projectStatus?.status??'UNKNOWN';
}
