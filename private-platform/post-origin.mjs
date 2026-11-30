// Browser POST origin gate. Never accept a foreign explicit origin.
export function validPostOrigin(req,production=process.env.NODE_ENV==='production'){
 if(req.method!=='POST')return true;
 const origin=req.get('origin'),host=req.get('host');
 if(!host||req.get('sec-fetch-site')==='cross-site')return false;
 if(!origin||origin==='null'){
   // Some browsers omit/serialize Origin as null on same-origin navigation.
   // Browser-controlled Fetch Metadata must explicitly assert same-origin.
   return req.get('sec-fetch-site')==='same-origin'&&req.get('sec-fetch-mode')==='navigate'&&req.get('sec-fetch-dest')==='document';
 }
 try{const u=new URL(origin);return u.host===host&&(u.protocol==='https:'||(!production&&u.protocol==='http:'))&&u.origin===origin;}catch{return false;}
}
