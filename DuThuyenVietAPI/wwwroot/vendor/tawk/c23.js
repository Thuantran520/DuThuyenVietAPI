import{p as r,L,D as u,d as it,i as rt,a9 as lt,n as J,O as st,J as ct,o as dt,B as mt,e as ut,f as pt,x as ht,v as ft,a4 as gt,aa as bt,ab as wt}from"https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-main.js";const X=["emitter","i18n","socket","jsApi","tawkWindow","widgetSettings","chatManager","audioPlayer","scheduler","sessionManager","activityMonitor","webStorage","logger"],T={colorYiq(i){const h=parseInt(i.slice(1,3),16),d=parseInt(i.slice(3,5),16),m=parseInt(i.slice(5,7),16);return(h*299+d*587+m*144)/1e3>=180?"#000000":"#FFFFFF"}};function kt(){return{isRTL:r(()=>u().isRTL),language:r(()=>u().language),headerBgColor:r(()=>u().headerBgColor),headerTxtColor:r(()=>u().headerTxtColor),visitorBgColor:r(()=>u().visitorBgColor),visitorTxtColor:r(()=>u().visitorTxtColor),agentBgColor:r(()=>u().agentBgColor),agentTxtColor:r(()=>u().agentTxtColor),mobileBrowserName:r(()=>L().mobileBrowserName),isIE:r(()=>L().isIE),browserVersion:r(()=>L().version)}}const vt=["id","srcdoc","src","title","width","height"],xt=it({name:"WidgetIFrame",__name:"WidgetIFrame",props:{width:{default:void 0},height:{default:void 0},cssLink:{default:void 0},styleObject:{default:()=>({})},classString:{default:""},isMaxWidget:{type:Boolean,default:!1},title:{default:void 0},onLoad:{type:[Function,null],default:null}},setup(i){const h=Object.fromEntries(X.map(t=>[t,rt(t,void 0)])),d=h.emitter,m=h.jsApi,{isRTL:$,language:y,headerBgColor:l,headerTxtColor:k,visitorBgColor:x,visitorTxtColor:I,agentBgColor:F,agentTxtColor:O,mobileBrowserName:_,isIE:M,browserVersion:W}=kt(),f=i,z=lt(),Q=J(st()),g=J(null),C=gt([]);function Z(){return f.styleObject?Object.entries(f.styleObject).map(([t,o])=>t+o).join(" "):""}function A(t,o){const a=T.colorYiq(l.value)==="#FFFFFF"?"rgba(255, 255, 255, 0.6)":"#92929e";let e=`:root {
		--tawk-header-background-color: ${l.value} !important;
		--tawk-header-background-color-alpha: ${l.value}50 !important;
		--tawk-header-text-color: ${k.value} !important;
		--tawk-header-scrollbar-thumb-color: ${a} !important;
		--tawk-header-override-padding-top: ${t} !important;
		--tawk-footer-override-padding-bottom: ${o} !important;
	}`;return e+=`.tawk-chat-bubble code,
		.tawk-chat-bubble pre {
		border-color: ${T.colorYiq(x.value)}40 !important;
		background-color: ${T.colorYiq(x.value)}20 !important;
	}`,e+=`.tawk-visitor-chat-bubble {
		background: ${x.value} !important;
		color: ${I.value} !important;
	}`,e+=`.tawk-visitor-chat-bubble .tawk-timeago {
		color: ${I.value} !important;
	}`,e+=`.tawk-agent-chat-bubble {
		background: ${F.value} !important;
		color: ${O.value} !important;
	}`,e+=`.tawk-agent-chat-bubble .tawk-timeago {
		color: ${O.value} !important;
	}`,e+=`.tawk-agent-chat-bubble-dots {
		background: ${F.value} !important;
	}`,e}function tt(){let t="";return M.value&&W.value<=11&&(t+=`.tawk-custom-color-inverse {
			background-color: ${k.value} !important;
			color: ${l.value} !important;
		}
		.tawk-custom-border-color {
			border-color: ${l.value} !important;
		}
		.tawk-custom-border-left {
			border-left: 5px solid ${l.value} !important;
		}
		.tawk-custom-color {
			background-color: ${l.value} !important;
			color: ${k.value} !important;
		}
		.tawk-custom-text-color {
			color: ${l.value} !important;
		}
		.tawk-custom-text-color-inverse {
			color: ${k.value} !important;
		}
		.tawk-custom-image .tawk-image {
			max-height: 250px;
		}
		.tawk-timeago {
			font-size: .75rem !important;
			font-family: 'Lato', sans-serif !important;
		}
		.tawk-main-panel .tawk-chat-panel {
			height: 100%;
		}
		.tawk-tooltip-hover {
			max-width: 120px;
		}
		.card-container:first-child::before {
			background-color: ${l.value} !important;
		}
		.tawk-form-wrapper .tawk-input:-ms-input-placeholder,
		.tawk-form-wrapper .tawk-textarea:-ms-input-placeholder {
			opacity: 1 !important;
		}
		.tawk-home-list-chat-content {
			-ms-flex-grow:1;
			-ms-flex: 1;
			width: auto;
		}
		.tawk-home-list-chat-content .tawk-custom-chat-left {
			flex: 0 0 50%;
			max-width: 50%;
			display: inline-block;
		}
		.tawk-home-list-chat-content .tawk-custom-chat-right {
			flex: 0 0 40%;
			max-width: 40%;
			width: 100%;
		}
		.tawk-home-list-chat-content .tawk-custom-chat-right .tawk-timeago {
			display: inline-block;
			word-wrap: break-word;
			word-break: all;
			width: 100%;
		}`),M.value&&W.value<=10&&(t+=`
			.tawk-custom-flex-1 {
				flex: 0 0 auto !important;
			}
			.tawk-input, .tawk-select, .tawk-textarea, .tawk-chatinput-editor, .tawk-form-label {
				font-size: .812rem !important;
				font-family: 'Lato', sans-serif !important;
			}
		`),t}function D(){var a,e,c;let t="1rem",o="0";if(_.value){const n=(e=(a=m==null?void 0:m.local_API)==null?void 0:a.customStyle)==null?void 0:e.visibility;(c=n==null?void 0:n.mobile)!=null&&c.maximized&&(n.mobile.maximized.paddingTop&&(t=`${n.mobile.maximized.paddingTop}px`),n.mobile.maximized.paddingBottom&&(o=`${n.mobile.maximized.paddingBottom}px`))}return{paddingTop:t,paddingBottom:o}}function et(t){const{paddingTop:o,paddingBottom:a}=D(),e=document.createElement("style");e.classList.add("tawk-global-variables");let c=A(o,a);c+=tt(),e.appendChild(document.createTextNode(c)),t.appendChild(e)}function ot(){var w,b;const t=(w=g.value)==null?void 0:w.contentDocument;if(!t)return;const o=t.head,a=o.querySelector(".tawk-global-variables");a&&((b=a.parentNode)==null||b.removeChild(a));const{paddingTop:e,paddingBottom:c}=D(),n=document.createElement("style");n.classList.add("tawk-global-variables");let p=A(e,c);n.appendChild(document.createTextNode(p)),o.appendChild(n)}let N=null,s=null;function at(t){if(t.compatMode!=="BackCompat")return;try{t.open(),t.write("<!DOCTYPE html><html><head></head><body></body></html>")}catch{}finally{t.close()}const o=t.documentElement??t.appendChild(t.createElement("html"));t.head||o.insertBefore(t.createElement("head"),o.firstChild),t.body||o.appendChild(t.createElement("body"))}function j(){var R,H,K;const t=(R=g.value)==null?void 0:R.contentDocument;if(!t||t===N)return;N=t,s==null||s(),s=null,f.isMaxWidget&&at(t);const o=t.documentElement,a=t.body,e=t.head,c="https://fonts.googleapis.com/css?family=Lato:100,100i,300,300i,400,400i,700,700i,900,900i&subset=latin-ext",n=document.createElement("div");n.style.width="100%",n.style.height="100%";const p=document.createElement("link"),w=document.createElement("link");p.href=(f.cssLink&&f.cssLink.startsWith("/")?window.location.origin+f.cssLink:f.cssLink)||"",p.rel="stylesheet",w.href=c,o.style.height="100%",a.style.height="100%",a.style.margin="0",a.appendChild(n),a.classList.add("font-lato"),$.value&&a.classList.add("tawk-rtl"),_.value&&(o.classList.add("tawk-mobile"),a.classList.add("tawk-mobile")),y.value&&o.setAttribute("lang",y.value);const b=document.createElement("meta");b.setAttribute("http-equiv","Content-Type"),b.content="text/html; charset=utf-8";const E=document.createElement("meta");E.name="viewport",E.content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no",e.appendChild(b),e.appendChild(E),et(e),(H=m==null?void 0:m.local_API)!=null&&H.disableWidgetFont||e.appendChild(w);const V=f.onLoad,G=z.default,U=(K=g.value)==null?void 0:K.contentWindow,Y=window.__VUE_DEVTOOLS_GLOBAL_HOOK__;U&&Y&&(U.__VUE_DEVTOOLS_GLOBAL_HOOK__=Y);const S=bt({name:"WidgetIFrameApp",mounted(){typeof V=="function"&&V()},render(){return wt("div",{style:"width: 100%; height: 100%;"},C.value)}});for(const B of X)h[B]!==void 0&&S.provide(B,h[B]);let v="pending";const P=()=>{v==="pending"&&(v="mounted",C.value=G?G():[],S.mount(n))};s=()=>{v==="mounted"&&S.unmount(),v="disposed"},p.onload=P,p.onerror=P,e.appendChild(p)}function q(){ot()}ct(()=>{const t=z.default;return t?t():[]},t=>{C.value=t},{flush:"pre"}),dt(()=>{d==null||d.on("updateWidgetSettings",q),(!f.isMaxWidget||nt())&&j()});function nt(){return!!g.value&&!g.value.hasAttribute("srcdoc")}return mt(()=>{d==null||d.off("updateWidgetSettings",q),s==null||s(),s=null}),(t,o)=>(ut(),pt("iframe",{id:Q.value,ref_key:"iframeRef",ref:g,srcdoc:i.isMaxWidget?"<html></html>":void 0,src:i.isMaxWidget?void 0:"about:blank",title:i.title,frameborder:"0",scrolling:"no",width:i.width,height:i.height,style:ft(Z()),class:ht(i.classString),referrerpolicy:"no-referrer-when-downgrade",onLoad:j},null,46,vt))}}),Ct={"outline:":"none !important;","visibility:":"visible !important;","resize:":"none !important;","box-shadow:":"none !important;","overflow:":"visible !important;","background:":"none !important;","opacity:":"1 !important;","filter:":"alpha(opacity=100) !important;","-ms-filter:":"progid:DXImageTransform.Microsoft.Alpha(Opacity 1}) !important;","-mz-opacity:":"1 !important;","-khtml-opacity:":"1 !important;","top:":"auto !important;","right:":"auto !important;","bottom:":"auto !important;","left:":"auto !important;","position:":"absolute !important;","border:":"0 !important;","min-height:":"auto !important;","min-width:":"auto !important;","max-height:":"none !important;","max-width:":"none !important;","padding:":"0 !important;","margin:":"0 !important;","-moz-transition-property:":"none !important;","-webkit-transition-property:":"none !important;","-o-transition-property:":"none !important;","transition-property:":"none !important;","transform:":"none !important;","-webkit-transform:":"none !important;","-ms-transform:":"none !important;","width:":"auto !important;","height:":"auto !important;","display:":"block !important;","z-index:":"auto !important;","background-color:":"transparent !important;","cursor:":"none !important;","float:":"none !important;","border-radius:":"unset !important;","pointer-events:":"auto !important;","clip:":"auto !important;","color-scheme:":"light !important;"};export{Ct as G,xt as _};
