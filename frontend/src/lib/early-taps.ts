/**
 * Runs inline while the page is still loading. A button tapped before React has
 * taken it over would do nothing, so the tap is kept and repeated once the button
 * is ready. Links and form submissions are left to the browser.
 */
export const earlyTapsScript = `(function(){
var waiting=[],timer=0,ready=function(e){return Object.keys(e).some(function(k){return k.indexOf("__reactProps$")===0})};
function replay(){
timer=0;
waiting=waiting.filter(function(w){
if(!w.button.isConnected||Date.now()-w.at>10000)return false;
if(!ready(w.button))return true;
w.button.click();return false});
if(waiting.length)timer=setTimeout(replay,40)}
document.addEventListener("click",function(event){
var button=event.target instanceof Element&&event.target.closest("button");
if(!button||button.disabled||(button.form&&button.type!=="button")||ready(button))return;
if(!waiting.some(function(w){return w.button===button}))waiting.push({button:button,at:Date.now()});
if(!timer)timer=setTimeout(replay,40)},true)})()`;
