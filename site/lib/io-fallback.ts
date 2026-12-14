// IntersectionObserver 运行时兜底（内联进 <head>，水合前执行）。
//
// 背景：个别嵌入式 webview（如 ZCode IAB）注册的 IntersectionObserver
// 永远不派发回调，且 rAF 挂起、定时器节流。本站的 demo 小窗 iframe 懒挂载
// （useEverInView）等依赖 IO —— 回调一死功能就瘫。
//
// 策略（三段式，从页面加载第一刻生效）：
//   1. 立即用"记录型包装器"替换构造器：每个 observe() 都登记 {cb, el}，
//      同时照常委托给原生 IO —— 正常浏览器行为零变化；
//   2. 用 fixed 在视口左上角的 1×1 探针验证原生 IO 是否真的派发回调；
//   3. 600ms 内探针未触发（IO 死）→ 同步补发所有已登记的回调，并把构造器
//      换成"观察即相交"的同步桩（不能依赖 rAF/setTimeout —— 该环境下
//      rAF 挂起、定时器 1Hz）。探针触发（IO 活）→ 还原原生构造器。
export const IO_FALLBACK_SCRIPT = `(function(){var RealIO=window.IntersectionObserver;function Stub(cb){this.observe=function(el){try{cb([{isIntersecting:true,intersectionRatio:1,target:el}],this);}catch(e){}};this.unobserve=function(){};this.disconnect=function(){};this.takeRecords=function(){return[];};}if(!RealIO)return window.IntersectionObserver=Stub;var registered=[];window.IntersectionObserver=function(cb,opts){var real=new RealIO(cb,opts);return{observe:function(el){registered.push({cb:cb,el:el,w:this});real.observe(el);},unobserve:function(el){real.unobserve(el);},disconnect:function(){real.disconnect();},takeRecords:function(){return real.takeRecords();}};};var probe=document.createElement("div");probe.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;pointer-events:none";document.documentElement.appendChild(probe);var fired=false;try{var io=new RealIO(function(entries){if(entries&&entries.length)fired=true;io.disconnect();});io.observe(probe);}catch(e){fired=true;}setTimeout(function(){probe.remove();if(fired){window.IntersectionObserver=RealIO;return;}registered.forEach(function(r){try{r.cb([{isIntersecting:true,intersectionRatio:1,target:r.el}],r.w);}catch(e){}});window.IntersectionObserver=Stub;},600);})();`;
