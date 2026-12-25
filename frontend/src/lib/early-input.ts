/**
 * Runs inline while the page is still loading. A button tapped before React has
 * taken it over would do nothing, and text typed before then would be cleared, so
 * both are kept and repeated once the element is ready. Links and form submissions
 * are left to the browser. React ignores a value it already knows, so a kept value
 * is cleared through React first and then set past it.
 */
export const earlyInputScript = `(function(){
var waiting=[],timer=0,ready=function(e){return Object.keys(e).some(function(k){return k.indexOf("__reactProps$")===0})};
function restore(w){
var e=w.element;
if(w.kind==="tap")return e.click();
if(e.type==="checkbox"){e.checked=!w.value;return e.click()}
var value=e.value||w.value;
if(e.tagName!=="SELECT"){
var start=null;try{start=e.selectionStart}catch(_){}
e.value="";
Object.getOwnPropertyDescriptor(e.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(e,value);
if(document.activeElement===e&&start!==null)try{e.setSelectionRange(start,start)}catch(_){}
return e.dispatchEvent(new Event("input",{bubbles:true}))}
e.value=w.value;e.dispatchEvent(new Event("change",{bubbles:true}))}
function replay(){
timer=0;
var due=[];
waiting=waiting.filter(function(w){
if(!w.element.isConnected||Date.now()-w.at>30000)return false;
if(!ready(w.element))return true;
due.push(w);return false});
due.forEach(restore);
if(waiting.length)timer=setTimeout(replay,40)}
function keep(kind,element,value){
var known=waiting.filter(function(w){return w.element===element&&w.kind===kind})[0];
if(known){known.value=value;known.at=Date.now()}else waiting.push({kind:kind,element:element,value:value,at:Date.now()});
if(!timer)timer=setTimeout(replay,40)}
document.addEventListener("click",function(event){
var button=event.target instanceof Element&&event.target.closest("button");
if(!button||button.disabled||(button.form&&button.type!=="button")||ready(button))return;
keep("tap",button)},true);
["input","change"].forEach(function(name){document.addEventListener(name,function(event){
var field=event.target;
if(!(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement||field instanceof HTMLSelectElement)||field.type==="file"||field.type==="radio"||ready(field))return;
keep("value",field,field.type==="checkbox"?field.checked:field.value)},true)})})()`;
