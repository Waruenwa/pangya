import { useId } from 'react';

function Crest({ theme, dark, gold, metal }) {
  if (dark) return <g stroke="var(--light)" strokeWidth="3">
    <path fill={metal} d="M-77 0C-114-7-103-61-67-59C-58-107 14-120 37-76Q78-84 80-48C114-34 98 0 76 0Z"/>
    {theme !== 'bogey' && <path className="resultBolt" fill="#fff" d="M-3-82L-34-32H-7L-17 7L35-52H7L26-82Z"/>}
  </g>;
  if (theme === 'par') return <path fill={gold} stroke="#fff3aa" strokeWidth="4" strokeLinejoin="round"
    d="M0-114L19-74L65-68L32-36L40 8L0-13L-40 8L-32-36L-65-68L-19-74Z"/>;
  if (theme === 'ace') return <g>
    {[-1,1].map(side => <g key={side} transform={'scale('+side+' 1)'} fill={gold}>
      <path d="M62 10Q166 0 197-87" stroke="#ffd75e" fill="none" strokeWidth="4"/>
      {[0,1,2,3,4].map(i => <path key={i} transform={`translate(${99+i*21} ${5-i*i*3.6}) rotate(${-i*10})`}
        d="M0 0Q-24-12-16-40Q5-26 0 0Q14-19 42-11Q28 7 0 0"/>)}
    </g>)}
    <circle r="60" cy="-28" fill={metal} stroke="#ffe597" strokeWidth="4"/>
    <path fill={gold} stroke="#fff6bb" strokeWidth="3" d="M-44-68L-59-116L-23-95L0-134L23-95L59-116L44-68Q0-82-44-68Z"/>
    <path fill="#de3d41" d="M0-112L9-99L0-87L-9-99Z"/>
  </g>;
  return <g fill={theme === 'birdie' ? metal : gold} stroke="#fffde2" strokeWidth="2">
    {[-1,1].map(side => <path key={side} transform={'scale('+side+' 1)'}
      d="M10-16Q62-110 160-111Q151-88 106-70L148-81Q130-51 84-44L124-49Q95-20 59-24L88-17Q51 2 13-1Z"/>)}
    <path d="M-43 10Q-21-20-19-52Q-13-97 28-76L48-59L23-58Q15-10-15 0Z"/>
    <circle cx="15" cy="-68" r="4" fill="#302249" stroke="none"/>
  </g>;
}

export default function ResultBadge({ theme, dark, label }) {
  const id = useId().replaceAll(':','');
  const paint = name => 'url(#' + id + name + ')';
  const width = Math.min(690, label.length * 71);
  const gradients = {
    face:['#fff','var(--light)','var(--face)','var(--light)'],
    gold:['#fffde0','#ffe86e','#e9890d','#ffed80'],
    metal:dark ? ['var(--light)','var(--face)','var(--edge)','var(--shade)'] : ['#fff','#fff','#cbeaff','#78b6f3'],
    orbit:['var(--edge)','var(--light)','#fff','var(--edge)'],
  };
  return <svg className="resultBadge" viewBox="0 0 840 348" role="img" aria-label={label}>
    <defs>
      {Object.entries(gradients).map(([key, colors]) => <linearGradient key={key} id={id+key} x2="0" y2="1">
        {colors.map((color,i) => <stop key={i} offset={[0,.44,.62,1][i]} stopColor={color}/>)}
      </linearGradient>)}
    </defs>
    <g transform="translate(420 185)">
      {!dark && <g className="resultOrbit" fill={paint('orbit')}>
        <path d="M-320 88C-611-62 166-138 353-78C109-109-539-19-320 88Z"/>
        <path d="M327-62C584 48 14 104-331 126C-103 69 501 57 327-62Z"/>
      </g>}
      <g className="resultCrest" transform="translate(0 -28)">
        <Crest theme={theme} dark={dark} gold={paint('gold')} metal={paint('metal')}/>
      </g>
      {theme === 'ace' && <path fill="#67207d" stroke="#ffce52" strokeWidth="5" d="M-400-13Q0-80 400-13L378 28L400 82Q0 33-400 82L-378 28Z"/>}
      <g transform="rotate(-3) skewX(-11)" textAnchor="middle" strokeLinejoin="round">
        {['var(--shade)','var(--edge)','var(--shade)',paint('face')].map((fill,i) =>
          <text key={i} y={[72,66,60,56][i]} fill={fill} stroke={i===3?'var(--light)':fill}
            strokeWidth={[21,17,11,2][i]} textLength={width} lengthAdjust="spacingAndGlyphs">{label}</text>)}
      </g>
      {Array.from({length:dark?16:12},(_,i) =>
        <g key={i} transform={`translate(${(i%2?1:-1)*(135+(i*71)%247)} ${(i*47)%225-129})`}>
          <path className="resultParticle" style={{animationDelay: -i*.17+'s'}}
            fill={dark?'var(--light)':i%3?'white':'#ffed75'}
            d={dark?'M0 0l-9 34 5-2Z':'M0-18Q2-2 14 0Q2 2 0 18Q-2 2-14 0Q-2-2 0-18'}/>
        </g>)}
    </g>
  </svg>;
}
