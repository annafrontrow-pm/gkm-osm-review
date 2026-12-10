import {areaOsmFile} from './areaOsmFiles';
export function routeOsmFiles(areas?:readonly {gid:string}[]):string[]{
 return [...new Set((areas??[]).map(a=>areaOsmFile(a.gid)).filter((file):file is string=>file!==null))];
}
