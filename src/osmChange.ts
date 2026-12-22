import { toLonLat } from 'ol/proj';
export type ExportEntry={id:string;entry:{coordinates:number[][];highway:string;surface:string;anchors?:Array<{endpoint:number;wayId:string;position:number[];nodeId?:string}>}};
export type VerifiedWay={ids:string[];vertices:number[][];version:string;tags:Array<[string,string]>};
export function requiredWayIds(selectedEntries:ExportEntry[]):Set<string>{
      const usedWays=new Set<string>();
      for(const {id,entry} of selectedEntries){
        if(!Array.isArray(entry.coordinates)||entry.coordinates.length<2||!entry.coordinates.every(c=>Array.isArray(c)&&c.length>=2&&c.every(Number.isFinite)))throw new Error(id+': ogiltig sparad geometri.');
        if(!Array.isArray(entry.anchors)||entry.anchors.length<2||!entry.anchors.every(a=>Number.isInteger(a.endpoint)&&a.endpoint>=0&&/^\d+$/.test(a.wayId)&&Array.isArray(a.position)&&a.position.length>=2&&a.position.every(Number.isFinite))||new Set(entry.anchors.map(a=>a.endpoint)).size!==entry.anchors.length||!entry.anchors.some(a=>a.endpoint===0)||!entry.anchors.some(a=>a.endpoint===1))throw new Error(id+': saknar två verifierbara sparade OSM-anslutningar. Öppna och spara om förslaget.');
        for(const anchor of entry.anchors){
          if(anchor.nodeId!==undefined&&(typeof anchor.nodeId!=='string'||!/^[1-9]\d*$/.test(anchor.nodeId)))throw new Error(id+': ogiltigt OSM-nod-ID.');
          usedWays.add(anchor.wayId);
        }
      }

 return usedWays;
}
export function generateOsmChange(selectedEntries:ExportEntry[],verifiedWays:Map<string,VerifiedWay>){
 requiredWayIds(selectedEntries);
    const changes=new Map<string,{ids:string[];vertices:number[][];insertions:Array<{after:number;fraction:number;id:string}>;version:string;tags:Array<[string,string]>}>();
    const escapeXml=(value:string)=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    let nextId=-1;
    const createdNodes:string[]=[];
    const createdWays:string[]=[];
    const nodeAt=(coordinate:number[])=>{
      const id=String(nextId--);
      const [lon,lat]=toLonLat(coordinate);
      if(!Number.isFinite(lon)||!Number.isFinite(lat))throw new Error('Ogiltiga koordinater i förslag.');
      createdNodes.push('    <node id="'+id+'" lat="'+lat.toFixed(8)+'" lon="'+lon.toFixed(8)+'" visible="true" />');
      return id;
    };

 for(const [id,way] of verifiedWays)changes.set(id,{...way,insertions:[]});
      const sharedAnchorNodes=new Map<string,string>();
      const snapNode=(anchor:{endpoint:number;wayId:string;position:number[];nodeId?:string})=>{
        const key=anchor.wayId+':'+anchor.position.map(v=>v.toFixed(3)).join(':');
        const record=changes.get(anchor.wayId);
        if(!record)throw new Error('OSM-way saknas för anslutning.');
        const {vertices,ids}=record;

        if(anchor.nodeId!==undefined){
          const index=ids.indexOf(anchor.nodeId);
          if(index<0||!vertices[index])throw new Error('OSM-nod '+anchor.nodeId+' finns inte längre på OSM-way '+anchor.wayId+'. Öppna och granska förslaget igen.');
          const vertex=vertices[index];
          const distance=Math.hypot(vertex[0]-anchor.position[0],vertex[1]-anchor.position[1]);
          if(!Number.isFinite(distance)||distance>=0.15)throw new Error('OSM-nod '+anchor.nodeId+' har ändrad position. Öppna och granska förslaget igen.');
          return anchor.nodeId;
        }

        const shared=sharedAnchorNodes.get(key);
        if(shared)return shared;
        const existing=vertices.findIndex(v=>Math.hypot(v[0]-anchor.position[0],v[1]-anchor.position[1])<0.15);
        if(existing>=0)return ids[existing];
        let best={index:-1,distance:Infinity,fraction:0};
        for(let i=0;i<vertices.length-1;i++){
          const dx=vertices[i+1][0]-vertices[i][0],dy=vertices[i+1][1]-vertices[i][1];
          const length=dx*dx+dy*dy;if(!length)continue;
          const fraction=Math.max(0,Math.min(1,((anchor.position[0]-vertices[i][0])*dx+(anchor.position[1]-vertices[i][1])*dy)/length));
          const distance=Math.hypot(anchor.position[0]-vertices[i][0]-fraction*dx,anchor.position[1]-vertices[i][1]-fraction*dy);
          if(distance<best.distance)best={index:i,distance,fraction};
        }
        if(best.index<0||best.distance>0.3)throw new Error('Anslutningen ligger inte på OSM-way '+anchor.wayId+'.');

        const id=nodeAt(anchor.position);
        record.insertions.push({after:best.index,fraction:best.fraction,id});
        sharedAnchorNodes.set(key,id);
        return id;
      };
      for(const {id,entry} of selectedEntries){
        const start=entry.anchors!.find(a=>a.endpoint===0)!;
        const end=entry.anchors!.find(a=>a.endpoint===1)!;
        const startId=snapNode(start),endId=snapNode(end);
        if(startId===endId)throw new Error(id+': båda ändpunkterna sammanfaller.');
        const points=entry.coordinates;
        const internal:Array<{segment:number;fraction:number;id:string}>=[];
        for(const anchor of entry.anchors!.filter(a=>a.endpoint>=2)){
          let best={segment:-1,fraction:0,distance:Infinity};
          for(let i=0;i<points.length-1;i++){
            const dx=points[i+1][0]-points[i][0],dy=points[i+1][1]-points[i][1],length=dx*dx+dy*dy;
            if(!length)continue;
            const fraction=Math.max(0,Math.min(1,((anchor.position[0]-points[i][0])*dx+(anchor.position[1]-points[i][1])*dy)/length));
            const distance=Math.hypot(anchor.position[0]-points[i][0]-fraction*dx,anchor.position[1]-points[i][1]-fraction*dy);
            if(distance<best.distance)best={segment:i,fraction,distance};
          }
          if(best.segment<0||best.distance>0.003)throw new Error(id+': intern anslutning ligger inte på korridoren.');
          internal.push({segment:best.segment,fraction:best.fraction,id:snapNode(anchor)});
        }
        const ordered:Array<{order:number;id?:string;coordinate?:number[]}>=points.map((coordinate,i)=>({order:i,coordinate,...(i===0?{id:startId}:i===points.length-1?{id:endId}:{})}));
        for(const anchor of internal){
          const order=anchor.segment+anchor.fraction;
          const existing=ordered.find(p=>Math.abs(p.order-order)<1e-8);
          if(existing){
            if(existing.id&&existing.id!==anchor.id)throw new Error(id+': flera olika OSM-noder vid samma anslutningsposition.');
            existing.id=anchor.id;
          }else ordered.push({order,id:anchor.id});
        }
        const refs=ordered.sort((a,b)=>a.order-b.order).map(p=>p.id??nodeAt(p.coordinate!)).filter((ref,i,all)=>i===0||ref!==all[i-1]);
        const tags=[['highway',entry.highway],...(entry.surface?[['surface',entry.surface]]:[])] as Array<[string,string]>;
        if(!entry.highway)throw new Error(id+': vägtyp saknas.');
        createdWays.push('    <way id="'+String(nextId--)+'" visible="true">',...refs.map(ref=>'      <nd ref="'+ref+'" />'),...tags.map(([k,v])=>'      <tag k="'+escapeXml(k)+'" v="'+escapeXml(v)+'" />'),'    </way>');
      }
      const modifiedWays:string[]=[];
      for(const [wayId,record] of changes){
        if(!record.insertions.length)continue;
        const ids=[...record.ids];
        for(const insertion of [...record.insertions].sort((a,b)=>b.after-a.after||b.fraction-a.fraction))ids.splice(insertion.after+1,0,insertion.id);
        modifiedWays.push('    <way id="'+wayId+'" version="'+record.version+'" visible="true">',...ids.map(ref=>'      <nd ref="'+ref+'" />'),...record.tags.map(([k,v])=>'      <tag k="'+escapeXml(k)+'" v="'+escapeXml(v)+'" />'),'    </way>');
      }
      const xml=['<?xml version="1.0" encoding="UTF-8"?>','<osmChange version="0.6" generator="GKM-OSM-review">','  <create>',...createdNodes,...createdWays,'  </create>','  <modify>',...modifiedWays,'  </modify>','</osmChange>'].join('\n');

 return {xml,modifiedWayCount:[...changes.values()].filter(record=>record.insertions.length>0).length};
}
