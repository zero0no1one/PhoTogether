export function isUuid(value){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)}
export function photoCursor(photo){return photo?`${photo.created}:${photo.id}`:null}
export function parsePhotoCursor(value){
 if(typeof value!=='string'||value.length>100)return null;
 const [created,id,...extra]=value.split(':');
 if(extra.length||!/^\d+$/.test(created)||!Number.isSafeInteger(Number(created))||!isUuid(id))return null;
 return {created:Number(created),id};
}
export function photoCursorFilter(cursor){return `created.lt.${cursor.created},and(created.eq.${cursor.created},id.lt.${cursor.id})`}
