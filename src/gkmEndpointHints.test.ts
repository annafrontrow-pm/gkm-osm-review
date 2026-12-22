import {describe,expect,it} from 'vitest';
import {gkmEndpointHints, missingGkmEndpoints} from './gkmEndpointHints';
const properties = {case_id:'K-F'};
const ends = [[11.95373135,57.70122534],[11.95203,57.69975]];
const stops = [
  {properties:{...properties,designation:'K',role:'start'},geometry:{type:'Point',coordinates:[11.95221609,57.7001115]}},
  {properties:{...properties,designation:'F',role:'end'},geometry:{type:'Point',coordinates:ends[1]}}
];
const feature = (type:string,coordinates:unknown) => ({properties,geometry:{type,coordinates}});
describe('GKM line ends at Järntorget',()=>{
  it('pairs the ends with K and F regardless of storage direction',()=>{
    for (const coords of [ends,ends.slice().reverse()]) {
      const hints=gkmEndpointHints('K-F',[feature('MultiLineString',[coords])],stops);
      expect(hints).toEqual(['Avstånd från läge K till motsvarande ände av GKM-linjen: cirka 153 m.']);
    }
  });
  it('skips missing or ambiguous geometry and unrelated stops',()=>{
    expect(gkmEndpointHints('K-F',[feature('MultiLineString',[ends,ends])],stops)).toEqual([]);
    expect(gkmEndpointHints('K-F',[feature('LineString',[])],stops)).toEqual([]);
    expect(gkmEndpointHints('other',[feature('LineString',ends)],stops)).toEqual([]);
  });
});

describe('missingGkmEndpoints',()=>{
  it('shows no fallback when both current positions exist',()=>{
    expect(missingGkmEndpoints('K-F',[feature('LineString',ends)],stops)).toEqual([]);
  });
  it('shows the unmatched geometry end without asserting stop identity',()=>{
    for(const coords of [ends,ends.slice().reverse()]){
      expect(missingGkmEndpoints('K-F',[feature('LineString',coords)],[stops[1]])).toEqual([{coordinates:ends[0]}]);
    }
  });
  it('shows both geometry ends when neither position exists',()=>{
    expect(missingGkmEndpoints('K-F',[feature('LineString',ends)],[])).toEqual(ends.map(coordinates=>({coordinates})));
  });
  it('does not choose an end when the current position is equidistant',()=>{
    const line=[[11.95,57.7],[11.952,57.7]];
    const midpoint={properties:{...properties,role:'start'},geometry:{type:'Point',coordinates:[11.951,57.7]}};
    expect(missingGkmEndpoints('K-F',[feature('LineString',line)],[midpoint])).toEqual(line.map(coordinates=>({coordinates})));
  });
  it('skips unrelated and multipart geometry',()=>{
    expect(missingGkmEndpoints('other',[feature('LineString',ends)],[])).toEqual([]);
    expect(missingGkmEndpoints('K-F',[feature('MultiLineString',[ends,ends])],[])).toEqual([]);
  });
});
