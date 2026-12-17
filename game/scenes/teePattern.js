// Compile just one motif into the turf shader. Coordinates are in tee radii.
export function teePattern(number) {
  const colors = number <= 3 ? ['.24,.55,.20','.56,.77,.27','.32,.625,.205']
    : number <= 6 ? ['.07,.45,.38','.43,.76,.49','.12,.57,.46']
    : number <= 9 ? ['.24,.46,.27','.62,.77,.36','.98,.58,.64']
    : ['.15,.39,.46','.33,.70,.57','.98,.83,.39'];
  const shapes = {
    1: 'min(length(leaf-vec2(.13,.50))-.226, max(max(leaf.x-.49*leaf.y,.14-leaf.y),leaf.y-.43))',
    2: 'abs(abs(radius-.49)-.15)-.064',
    3: 'max(abs(p.y+.95*abs(p.x)-.18)-.125,radius-.74)',
    4: 'max(abs(p.y-.16*sin(p.x*6.))-.12,radius-.75)',
    5: 'max(abs(abs(p.y-.11*sin(p.x*6.))-.28)-.068,radius-.76)',
    6: 'max(abs(radius-.54-.12*sin(angle*6.))-.083,radius-.76)',
    7: 'radius-.50-.22*cos(5.*angle)',
    8: 'abs(radius-.54-.15*cos(5.*angle))-.075',
    9: 'radius-.54-.18*cos(5.*angle)+.065*cos(10.*angle)',
    10: 'pAbs.x+pAbs.y+.87*min(pAbs.x,pAbs.y)-.74',
    11: 'abs(radius-.53-.17*cos(angle*6.))-.071',
    12: 'radius-.47-.11*cos(angle*8.)-.16*cos(angle*4.)',
  };
  return `
    vec3 turf = mix(vec3(${colors[0]}),vec3(${colors[1]}),1.-smoothstep(.87-feather,.87+feather,radius));
    turf += vec3(.27,.19,.045)*(1.-smoothstep(.016-feather,.016+feather,abs(radius-.94)));
    vec2 pAbs = abs(p);
    ${number === 1 ? 'vec2 leaf = vec2(abs(pAbs.x-pAbs.y),pAbs.x+pAbs.y)*.707107;' : ''}
    ${number >= 6 && number !== 10 ? 'float angle = atan(p.x,p.y+.00001);' : ''}
    float shape = ${shapes[number]};
    turf = mix(turf,vec3(${colors[2]}),1.-smoothstep(-feather,feather,shape));
    turf = mix(turf,vec3(.61,.8,.29),1.-smoothstep(.20-feather,.20+feather,radius));
    fairway = mix(fairway,turf*(1.+mottling+.037*fineMow),1.-smoothstep(.985-feather,1.+feather,radius));`;
}
