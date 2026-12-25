export const BUCKET='p06-attachments';
export const MAX_FILE_SIZE=20*1024*1024;
export const FILE_TYPES={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',txt:'text/plain',md:'text/plain',csv:'text/csv',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav'};
export const FILE_ACCEPT=Object.keys(FILE_TYPES).map(x=>'.'+x).join(',');
const encode=value=>btoa(String.fromCharCode(...new TextEncoder().encode(String(value)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=value=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)));
export function validateFile(file){
 const ext=file.name.split('.').pop().toLowerCase();
 if(!FILE_TYPES[ext])throw new Error('対応していない形式です。PDF・画像・Office文書・テキスト・音声を選んでください。');
 if(!file.size)throw new Error('空のファイルは添付できません。');
 if(file.size>MAX_FILE_SIZE)throw new Error('1ファイル20MB以下にしてください。');
 if(new TextEncoder().encode(file.name).length>240)throw new Error('ファイル名が長すぎます。短くして再度選択してください。');
 return FILE_TYPES[ext];
}
export function attachmentPrefix(userId,companyId){
 if(!/^[0-9a-f-]{36}$/i.test(userId)||!companyId||String(companyId).length>200)throw new Error('企業またはログイン情報を確認してください。');
 return `${userId}/${encode(companyId)}`;
}
export function attachmentName(name){try{return decode(name.slice(name.indexOf('__')+2));}catch{return '添付ファイル';}}
export function fileKind(name){
 const ext=String(name||'').split('.').pop().toLowerCase();
 if(ext==='pdf')return 'pdf';
 if(['png','jpg','jpeg','webp','gif'].includes(ext))return 'image';
 if(['txt','md','csv','json'].includes(ext))return 'text';
 return 'other';
}
export function createAttachmentStore(client, expectedUserId = undefined){
 const auth=async()=>{if(!client)throw new Error('ファイル添付にはクラウドへのログインが必要です。');const {data,error}=await client.auth.getUser();if(error||!data?.user||(expectedUserId && expectedUserId !== data.user.id))throw new Error('ログインし直してから再試行してください。');return data.user.id;};
 const listFolder=async prefix=>{
  const result=[];
  for(let offset=0;;offset+=100){
   const {data,error}=await client.storage.from(BUCKET).list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}});
   if(error)throw error;
   result.push(...(data||[]));
   if((data||[]).length<100)return result;
  }
 };
 const pathFor=async(companyId,name)=>{if(!/^[a-f0-9-]{36}__[A-Za-z0-9_-]+$/i.test(name))throw new Error('ファイル情報が不正です。');return `${attachmentPrefix(await auth(),companyId)}/${name}`;};
 return {
  async list(companyId){const prefix=attachmentPrefix(await auth(),companyId);return (await listFolder(prefix)).filter(f=>f.id).map(f=>({...f,displayName:attachmentName(f.name)}));},
  async clear(companyIds){
   const userId=await auth();
   const prefixes=companyIds==null
    ? (await listFolder(userId)).filter(entry=>!entry.id).map(entry=>`${userId}/${entry.name}`)
    : companyIds.map(id=>attachmentPrefix(userId,id));
   const paths=[];
   for(const prefix of prefixes){
    paths.push(...(await listFolder(prefix)).filter(entry=>entry.id).map(entry=>`${prefix}/${entry.name}`));
   }
   for(let offset=0;offset<paths.length;offset+=100){
    const {error}=await client.storage.from(BUCKET).remove(paths.slice(offset,offset+100));
    if(error)throw error;
   }
  },
  async upload(companyId,file){const contentType=validateFile(file);const name=crypto.randomUUID()+'__'+encode(file.name);const path=await pathFor(companyId,name);const {error}=await client.storage.from(BUCKET).upload(path,file,{contentType,cacheControl:'0',upsert:false});if(error)throw error;return name;},
  async importLocal(companyId, file) {
   // Reuse the guest file ID so a retry can recognize an uploaded file.
   const name = file.name + '__' + encode(file.displayName);
   const prefix = attachmentPrefix(await auth(), companyId);
   if ((await listFolder(prefix)).some(entry => entry.id && entry.name === name)) return;
   const path = `${prefix}/${name}`;
   const {error} = await client.storage.from(BUCKET).upload(path, file.blob, {
    contentType: file.blob.type, cacheControl: '0', upsert: false,
   });
   if (error) throw error;
  },
  async download(companyId,name){const {data,error}=await client.storage.from(BUCKET).download(await pathFor(companyId,name));if(error)throw error;return data;},
  async remove(companyId,name){const {error}=await client.storage.from(BUCKET).remove([await pathFor(companyId,name)]);if(error)throw error;}
 };
}
