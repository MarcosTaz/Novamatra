'use strict';
(()=>{const target=document.getElementById('decreia-poll');if(!target)return;
const id=target.dataset.id,original=target.dataset.status;
if(!/^[a-f0-9-]{36}$/.test(id))return;
async function poll(){try{const res=await fetch('/decreia/pedidos/'+id+'/estado',{cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}});if(res.redirected){location.assign('/decreia/entrar');return;}if(res.ok){const x=await res.json();if(x.status!==original||x.stored){location.reload();return;}}}catch{}setTimeout(poll,15000);}
setTimeout(poll,1500);})();
