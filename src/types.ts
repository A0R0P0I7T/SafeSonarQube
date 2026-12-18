export type Finding = { key:string; rule:string; severity:string; component:string; line?:number; message:string; type:string };
export type WorkItem = { finding:Finding; status:'queued'|'working'|'proposed'|'rejected'|'needs_review'; branch?:string; report?:string; updatedAt:string };
export type State = { schema:1; cycle:number; items:Record<string,WorkItem>; lastScan?:string };
