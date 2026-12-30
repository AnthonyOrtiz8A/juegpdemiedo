// Una clave anónima por navegador. El nombre visible se puede cambiar o repetir.
function loadProfile(){
  const key="pasillo.profile";
  try {
    const saved=localStorage.getItem(key);
    if(saved && /^[0-9a-f]{64}$/.test(saved))return saved;
  } catch {}
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
  try {localStorage.setItem(key,token);}catch{}
  return token;
}
export const profile=loadProfile();
