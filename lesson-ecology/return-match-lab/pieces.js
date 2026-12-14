const piece=(pc,width='82%')=>{
 const fill=pc==pc.toUpperCase()?'#fff':'#111c2c', line=pc==pc.toUpperCase()?'#111c2c':'#fff';
 const body={
 q:'<path d="M7 12L15 21L16 9L23 20L24 6L26 20L34 9L33 21L42 12L36 32L38 40H10L12 32Z"/><path d="M11 29H37M12 33H36M11 37H37" stroke="LINE"/>',
 b:'<path d="M10 40L11 35L17 31C5 18 23 12 24 6C24 12 43 18 31 31L37 35L38 40Z"/><path d="M24 22L30 15M15 31H33M11 35H37" stroke="LINE"/>',
 n:'<path d="M10 40C12 27 23 31 21 21L10 27L5 24L12 14L11 6L17 10C30 6 39 17 37 36L39 40Z"/><path d="M11 35H37M17 16L18 16M26 14Q33 20 32 28" stroke="LINE"/>',
 k:'<path d="M24 4v10m-5-6h10" fill="none" stroke="#111c2c" stroke-width="3"/><path d="M11 31C6 26 3 16 10 15Q15 13 20 17Q20 13 24 12Q28 13 28 17C40 9 47 19 37 31L36 36 38 40Q24 44 10 40L12 36Z"/><path d="M11 31q13-5 26 0m-25 5q12-4 24 0M19 18q4 4 5 10q1-6 5-10" fill="none" stroke="LINE"/>',
 r:'<path d="M9 7H16V13H21V7H27V13H32V7H39V18L34 22V32L38 36V40H10V36L14 32V22L9 18Z"/><path stroke="LINE" d="M10 18H38M14 22H34M14 32H34M10 36H38" fill="none"/>',
 p:'<path d="M10 40C10 34 13 31 18 28C12 18 18 17 19 15C15 6 33 6 29 15C30 17 36 18 30 28C35 31 38 34 38 40Z"/>'
 }[pc.toLowerCase()];
 return '<svg width="'+width+'" viewBox="0 0 48 48" fill="'+fill+'" stroke="#111c2c" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2">'+body.replace(/LINE/g,line)+'</svg>'
};
const icon=(n='options')=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">'+({options:'<path d="M3 7h6m4 0h8M3 17h11m4 0h3"/><circle cx="10" cy="7" r="2.5"/><circle cx="16" cy="17" r="2.5"/>',down:'<path d="m6 9 6 6 6-6"/>',up:'<path d="m6 15 6-6 6 6"/>'}[n])+'</svg>';

