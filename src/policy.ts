import type {Finding} from './types.js';
const rules=new Set((process.env.SAFE_RULES??'').split(',').map(x=>x.trim()).filter(Boolean));
export function eligible(f:Finding){return rules.has(f.rule)&&!['BLOCKER','CRITICAL'].includes(f.severity)&&f.type!=='VULNERABILITY'&&!f.message.match(/secret|password|credential/i)}
