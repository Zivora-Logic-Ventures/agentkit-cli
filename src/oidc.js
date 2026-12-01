import {createPublicKey,verify,timingSafeEqual} from 'node:crypto';
import {strictJson} from './json.js';
import {signIdentity} from './governance.js';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
const text=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
function decode(part,max){if(typeof part!=='string'||part.length>max*2||!/^[A-Za-z0-9_-]+$/.test(part))throw Error('Invalid token encoding');const b=Buffer.from(part,'base64url');if(b.length>max||b.toString('base64url')!==part)throw Error('Invalid token encoding');return b;}
function json(part,max){return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(decode(part,max)),{maxChars:max});}
function same(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
// Trusted host supplies a reviewed issuer key set, a subject-to-account mapping and
// an atomic, single-use nonce consumer for the OIDC authentication session.
export function createOidcIdentityExchange({issuer,clientId,jwks,identitySigningKey,resolveSubject,consumeNonce,maxAgeSeconds=300}){
  const url=new URL(issuer);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!text(clientId,256)||!plain(jwks)||!Array.isArray(jwks.keys)||!jwks.keys.length||jwks.keys.length>32||typeof resolveSubject!=='function'||typeof consumeNonce!=='function'||!Number.isSafeInteger(maxAgeSeconds)||maxAgeSeconds<1||maxAgeSeconds>3600)throw Error('Invalid OIDC configuration');
  const keys=new Map();for(const j of jwks.keys){if(!plain(j)||j.kty!=='RSA'||!text(j.kid,128)||keys.has(j.kid)||(j.alg!==undefined&&j.alg!=='RS256')||(j.use!==undefined&&j.use!=='sig')||(j.key_ops!==undefined&&(!Array.isArray(j.key_ops)||!j.key_ops.includes('verify')))||Object.hasOwn(j,'d'))throw Error('Invalid OIDC signing key');const k=createPublicKey({format:'jwk',key:{kty:'RSA',n:j.n,e:j.e}});const bits=k.asymmetricKeyDetails?.modulusLength;if(k.asymmetricKeyType!=='rsa'||bits<2048||bits>4096)throw Error('Invalid OIDC signing key');keys.set(j.kid,k);}
  return async function exchange({idToken,nonce}){try{
    if(!text(idToken,32768)||!text(nonce,256)||nonce.length<16)throw Error();const parts=idToken.split('.');if(parts.length!==3)throw Error();const [a,b,c]=parts,h=json(a,2048),p=json(b,16384);if(!plain(h)||!plain(p)||Object.keys(h).some(k=>!['alg','kid','typ'].includes(k))||h.alg!=='RS256'||(h.typ!==undefined&&h.typ!=='JWT')||!keys.has(h.kid)||!verify('RSA-SHA256',Buffer.from(a+'.'+b),keys.get(h.kid),decode(c,512)))throw Error();
    const n=Math.floor(Date.now()/1000),aud=typeof p.aud==='string'?[p.aud]:p.aud;
    if(p.iss!==issuer||!text(p.sub,255)||!Array.isArray(aud)||!aud.length||aud.length>16||aud.some(x=>!text(x,256))||new Set(aud).size!==aud.length||!aud.includes(clientId)||(aud.length>1&&p.azp!==clientId)||(p.azp!==undefined&&p.azp!==clientId)||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>n||p.exp<=n||p.exp<=p.iat||n-p.iat>maxAgeSeconds||(p.nbf!==undefined&&(!Number.isSafeInteger(p.nbf)||p.nbf>n))||!same(p.nonce,nonce))throw Error();
    const account=await resolveSubject({issuer,subject:p.sub});if(!plain(account)||Object.keys(account).length!==5||!['organization','project','environment','tenant','principal'].every(k=>Object.hasOwn(account,k)&&id(account[k])))throw Error();
    if(await consumeNonce({issuer,clientId,nonce})!==true)throw Error();const issuedAt=Date.now(),expires=Math.min(issuedAt+300000,p.exp*1000);if(expires<=issuedAt)throw Error();return signIdentity({...account,issuedAt,expires},identitySigningKey);
  }catch{throw Error('OIDC_IDENTITY_DENIED');}};
}
