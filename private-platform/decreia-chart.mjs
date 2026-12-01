// Evidence chart: only finite, unique annual observations. Missing years break lines.
import {escapeHTML as h} from './security.mjs';
export function seriesChart(rows,unit=''){
 if(!Array.isArray(rows)||rows.length<2||rows.length>1001)return '';
 const sorted=rows.filter(r=>Number.isInteger(r?.year)&&r.year>=1&&r.year<=9999&&typeof r.value==='number'&&Number.isFinite(r.value)).sort((a,b)=>a.year-b.year);
 if(sorted.length!==rows.length||new Set(sorted.map(r=>r.year)).size!==sorted.length)return '';
 const first=sorted[0].year,last=sorted.at(-1).year,min=Math.min(...sorted.map(r=>r.value)),max=Math.max(...sorted.map(r=>r.value));
 const span=max-min;if(!Number.isFinite(span))return '';
 const w=840,ht=330,l=100,t=42,r=28,b=55,pw=w-l-r,ph=ht-t-b;
 const x=y=>l+(y-first)/(last-first)*pw;
 const y=v=>t+ph*(span===0?.5:(max-v)/span);
 const fmt=v=>new Intl.NumberFormat('en',{maximumSignificantDigits:5}).format(v);
 let grid='',path='',dots='';
 for(let i=0;i<5;i++){const yy=t+ph*i/4,v=max-span*i/4;grid+='<line x1="'+l+'" x2="'+(w-r)+'" y1="'+yy+'" y2="'+yy+'" stroke="#d6dfdc"/><text x="'+(l-10)+'" y="'+(yy+4)+'" text-anchor="end">'+h(fmt(v))+'</text>';}
 const ticks=[...new Set(Array.from({length:6},(_,i)=>Math.round(first+(last-first)*i/5)))];
 for(const yr of ticks)grid+='<text x="'+x(yr)+'" y="'+(ht-b+24)+'" text-anchor="middle">'+yr+'</text>';
 let prev=null;for(const p of sorted){const xx=x(p.year),yy=y(p.value);path+=(prev!==null&&p.year===prev+1?' L':' M')+xx.toFixed(2)+' '+yy.toFixed(2);dots+='<circle cx="'+xx.toFixed(2)+'" cy="'+yy.toFixed(2)+'" r="2.2" fill="#176e5b"><title>'+p.year+': '+h(String(p.value))+'</title></circle>';prev=p.year;}
 return '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 '+w+' '+ht+'" role="img" aria-label="Annual observations" style="max-width:840px;height:auto"><rect width="'+w+'" height="'+ht+'" rx="8" fill="#fff"/><g fill="#283a35" font-family="sans-serif" font-size="12"><text x="'+l+'" y="24" font-size="14">'+h(String(unit).slice(0,100))+'</text>'+grid+'</g><path d="'+path+'" stroke="#176e5b" stroke-width="2.5" fill="none"/>'+dots+'</svg>';
}
