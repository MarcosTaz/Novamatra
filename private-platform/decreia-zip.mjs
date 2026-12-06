// Read-only bounded ZIP central-directory inspection. No files are extracted to disk.
import {inflateRawSync} from 'node:zlib';
const MAX_ENTRIES=20000, MAX_LIST=200, MAX_SAMPLE=8, MAX_TEXT=128*1024;
function fail(reason){return {status:'REVIEW_REQUIRED',reason,entries:[],samples:[]};}
const textExt=/\.(txt|md|json|csv|tsv|py|js|mjs|ts|c|cpp|h|rs|go|lean|xml|yaml|yml|toml|ini|sql|log|tex|rst)$/i;
function crc32(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
export function inspectZip(data){
 try{
  if(!Buffer.isBuffer(data)||data.length<22)return fail('ZIP incompleto');
  let end=-1;
  for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(data.readUInt32LE(i)===0x06054b50&&i+22+data.readUInt16LE(i+20)===data.length){end=i;break;}
  if(end<0)return fail('Diretório central ausente ou arquivo truncado');
  const count=data.readUInt16LE(end+10),size=data.readUInt32LE(end+12),offset=data.readUInt32LE(end+16);
  if(data.readUInt16LE(end+4)||data.readUInt16LE(end+6)||data.readUInt16LE(end+8)!==count||count===65535||size===0xffffffff||offset===0xffffffff)return fail('ZIP64 ou arquivo multipartes: adaptador pendente');
  if(count>MAX_ENTRIES||offset+size!==end)return fail('Diretório central fora dos limites');
  let p=offset,uncompressed=0,compressed=0,unsafe=0,encrypted=0,dirs=0;const entries=[],samples=[],names=new Set();
  for(let i=0;i<count;i++){
   if(p+46>end||data.readUInt32LE(p)!==0x02014b50)return fail('Entrada central inválida');
   const flags=data.readUInt16LE(p+8),method=data.readUInt16LE(p+10),crc=data.readUInt32LE(p+16),packed=data.readUInt32LE(p+20),plain=data.readUInt32LE(p+24),nl=data.readUInt16LE(p+28),xl=data.readUInt16LE(p+30),cl=data.readUInt16LE(p+32),disk=data.readUInt16LE(p+34),attr=data.readUInt32LE(p+38),local=data.readUInt32LE(p+42),next=p+46+nl+xl+cl;
   if(next>end||!nl||disk||packed===0xffffffff||plain===0xffffffff||local===0xffffffff)return fail('Entrada ZIP64 ou inválida');
   const nameBytes=data.subarray(p+46,p+46+nl),name=nameBytes.toString('utf8').replaceAll('\\','/');
   const dir=name.endsWith('/'),symlink=((attr>>>16)&0xf000)===0xa000;
   const bad=/^(\/|[A-Za-z]:)|(?:^|\/)\.\.(?:\/|$)|[\u0000-\u001f\u007f]/.test(name)||symlink||names.has(name);
   names.add(name);if(bad)unsafe++;if(flags&1)encrypted++;if(dir)dirs++;
   uncompressed+=plain;compressed+=packed;
   if(entries.length<MAX_LIST)entries.push({name:name.slice(0,300),bytes:plain,compressedBytes:packed,unsafe:bad,encrypted:Boolean(flags&1),directory:dir});
   // Only small textual members; cap both compressed and decompressed size.
   if(!bad&&!dir&&!(flags&1)&&[0,8].includes(method)&&plain<=MAX_TEXT&&packed<=MAX_TEXT&&samples.length<MAX_SAMPLE&&textExt.test(name)){
    try{
     if(local+30>offset||data.readUInt32LE(local)!==0x04034b50||data.readUInt16LE(local+8)!==method||data.readUInt16LE(local+6)!==flags)throw Error('local');
     const ln=data.readUInt16LE(local+26),lx=data.readUInt16LE(local+28),start=local+30+ln+lx;
     if(start+packed>offset||!data.subarray(local+30,local+30+ln).equals(nameBytes))throw Error('range');
     const bytes=data.subarray(start,start+packed),out=method===0?bytes:inflateRawSync(bytes,{maxOutputLength:MAX_TEXT});
     if(out.length!==plain||crc32(out)!==crc)throw Error('crc');
     const text=new TextDecoder('utf-8',{fatal:true}).decode(out);
     if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw Error('binary');
     samples.push({name:name.slice(0,300),bytes:plain,preview:text.slice(0,2500)});
    }catch{/* Preserve the original, never claim that a failed member was read. */}
   }
   p=next;
  }
  if(p!==end)return fail('Comprimento do diretório divergente');
  return {status:unsafe||encrypted?'REVIEW_REQUIRED':'INDEXED',entryCount:count,directories:dirs,uncompressedBytes:uncompressed,compressedBytes:compressed,unsafeEntries:unsafe,encryptedEntries:encrypted,listed:entries.length,sampled:samples.length,entries,samples,scope:'Diretório central e amostras de texto; não verifica a integridade de todos os membros nem executa código.'};
 }catch{return fail('Estrutura ZIP inválida ou não suportada');}
}
