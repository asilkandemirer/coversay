const paths={
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 chevron:'<path d="m7 10 5 5 5-5"/>',
 work:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-5v-6h-4v6H5a2 2 0 0 1-2-2z"/>',
 benchmark:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M10 9v11"/>',
 market:'<path d="M4 18V6m0 12h16M8 14l4-4 3 2 5-6"/>',
 settings:'<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
 team:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2"/>',
 plus:'<path d="M12 5v14M5 12h14"/>', send:'<path d="M12 20V4m-6 6 6-6 6 6"/>',
 microphone:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
 stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
 heel:'<path d="M4 3c3 1 4 5 8 9l4 4 4 1a2 2 0 0 1 1 3h-7c-2 0-4-1-5-3l-3-5-1 8H3V9z"/>',
 telescope:'<path d="m4 11 13-6 2 4-13 6zM17 5l3-2 2 5-3 1M11 13v2m0 0-5 6m5-6 5 6"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h1a1.5 1.5 0 0 0 1-2.6 1.5 1.5 0 0 1 1-2.5h2a4 4 0 0 0 4-4C21 7 17 3 12 3Z"/><circle cx="7.5" cy="12" r="1"/><circle cx="10" cy="7.7" r="1"/><circle cx="14.5" cy="7.7" r="1"/><circle cx="17.5" cy="11" r="1"/>',
 person:'<circle cx="12" cy="8" r="3"/><path d="M6 20v-2a6 6 0 0 1 12 0v2"/>',
 pause:'<path d="M9 5v14M15 5v14"/>',
 play:'<path d="m8 5 12 7-12 7z"/>',
 glasses:'<rect x="3" y="9" width="7" height="6" rx="2"/><rect x="14" y="9" width="7" height="6" rx="2"/><path d="M10 11h4"/>',
 briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18"/>',
 easel:'<path d="M5 4h14v11H5zM12 4V2M8 15l-3 7m11-7 3 7m-7-7v5"/>',
 brush:'<path d="m10 14 8-10a2 2 0 0 1 3 3l-9 9m-2-2c-3-1-5 0-5 3 0 2-1 3-2 4 5 0 9-2 9-5z"/>',
 chart:'<path d="M4 4v16h16M8 16v-4m4 4V8m4 8v-6"/>',
 edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/>',
 copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
 like:'<path d="M7 10v10H3V10zm0 0 5-7c2 0 2 2 1 6h6c1 0 2 1 2 2l-2 7c0 1-1 2-2 2H7"/>',
 dislike:'<path d="M7 14V4H3v10zm0 0 5 7c2 0 2-2 1-6h6c1 0 2-1 2-2l-2-7c0-1-1-2-2-2H7"/>',
 download:'<path d="M12 4v11m-4-4 4 4 4-4M4 16v4h16v-4"/>',
 share:'<path d="M12 16V3m-4 4 4-4 4 4M5 11v9h14v-9"/>',
};
export function icon(name){
 const el=document.createElementNS('http://www.w3.org/2000/svg','svg');
 el.setAttribute('viewBox','0 0 24 24');el.setAttribute('fill','none');el.setAttribute('stroke','currentColor');el.setAttribute('stroke-width','1.65');el.setAttribute('stroke-linecap','round');el.setAttribute('stroke-linejoin','round');el.setAttribute('aria-hidden','true');el.innerHTML=paths[name]||paths.brush;return el;
}
