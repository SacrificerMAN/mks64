// Original Staunton-style illustrations. No external assets or fonts.
const shapes={
p:['M12.3 36h23.4l1.9 4.2H10.4z','M16 35.9c.1-5.1 5.5-5.9 5.7-12.3h4.6c.3 6.4 5.5 7.2 5.7 12.3z','M18.7 18.2a5.3 5.3 0 1 1 10.6 0 5.3 5.3 0 0 1-10.6 0z'],
r:['M10 36.8h28l1.2 4H8.8z','M14 32.8h20l2 4H12z','M17.5 21.5h13l1.7 11.3H15.8z','M13 10.8h5.2v5H22v-5h4v5h3.8v-5H35v8.3l-4.5 3.9h-13L13 19.1z'],
n:['M8.7 41 10 37h27.8l1.5 4z','M12 37h24l-.3-9.5C35.2 18.7 30 10.9 21.9 9L18 6.7l-.2 6.4c-2.2 2-3.2 4.8-5.8 6.9l-5 5.6 3.2 4.4 6.5-2 4.5-4.6c2 .2 3.4 1.1 4.2 2.4C22 32 14.2 30.5 12 37z'],
b:['M8.9 40.9 10.8 37h26.4l1.9 3.9z','M13.2 37c.5-3.3 2.5-4.7 6-5.3l2.2-4.1h5.2l2.2 4.1c3.5.6 5.5 2 6 5.3z','M14.3 21c0-4.6 4.7-8.7 9.7-12.2 5 3.5 9.7 7.6 9.7 12.2 0 4.1-4 6.8-9.7 6.8s-9.7-2.7-9.7-6.8z','M21.6 7a2.4 2.4 0 1 1 4.8 0 2.4 2.4 0 0 1-4.8 0z'],
q:['M7.7 41 9.5 37h29l1.8 4z','M12 36.9h24l-2-5.8H14z','M8.2 16.3 14 31h20l5.8-14.7-9.7 8 1-12-7.1 11-7.1-11 1 12z','M6.3 13.5a2.1 2.1 0 1 1 4.2 0 2.1 2.1 0 0 1-4.2 0z','M14.8 9.7a2.1 2.1 0 1 1 4.2 0 2.1 2.1 0 0 1-4.2 0z','M21.9 7.4a2.1 2.1 0 1 1 4.2 0 2.1 2.1 0 0 1-4.2 0z','M29 9.7a2.1 2.1 0 1 1 4.2 0 2.1 2.1 0 0 1-4.2 0z','M37.5 13.5a2.1 2.1 0 1 1 4.2 0 2.1 2.1 0 0 1-4.2 0z'],
k:['M8.7 41 10 37h28l1.3 4z','M13 36.8 15.2 30h17.6l2.2 6.8z','M15.2 30c-5.2-3.3-8.1-7.3-6.4-11.7 1.6-4.5 8.1-5.6 12.1-1.6L24 21l3.1-4.3c4-4 10.5-2.9 12.1 1.6 1.7 4.4-1.2 8.4-6.4 11.7z','M22 5.2h4v4h4v3.6h-4v5h-4v-5h-4V9.2h4z']
};
const detail={
 p:'M17 36h14',r:'M17.8 23h12.4 M14 33h20',n:'M20.5 16.5l1 .7m-9 8.4 1.1-.7 M29 19.2c3.1 3.5 4 8.2 4 12.8',
 b:'M23.2 22.8l4.2-5.5 M20.4 31.6h7.2',q:'M14.9 31.7h18.2 M24 19.5v3.3',k:'M24 21v8.1 M16.5 30h15'
};
export const pieces={};
for(const color of ['w','b'])for(const [type,layers] of Object.entries(shapes)){
 const white=color==='w',fill=white?'#f9f8f3':'#53524e',stroke=white?'#282825':'#1d1c19',line=white?'#383732':'#a9a79c';
 const path=layers.map(d=>'<path d="'+d+'"/>').join('');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g stroke-linejoin="round" stroke-linecap="round"><g fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.65">'+path+'</g><path d="'+detail[type]+'" fill="none" stroke="'+line+'" stroke-width="1.35"/></g></svg>';
 pieces[color+type]='data:image/svg+xml,'+encodeURIComponent(svg);
}
