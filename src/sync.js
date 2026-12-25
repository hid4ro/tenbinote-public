// Serializes writes and rejects stale revisions instead of overwriting another device.
export class WorkspaceSync {
  constructor({read, write, onRemote, onStatus, initialData = undefined, onInitialData = undefined}) {
    this.read=read; this.write=write; this.onRemote=onRemote; this.onStatus=onStatus;
    this.initialData=initialData; this.onInitialData=onInitialData;
    this.revision=0; this.pending=null; this.running=null; this.disposed=false; this.conflict=false;
  }
  async load() {
    const row=await this.read();
    if(this.disposed)return;
    this.revision=row?.revision??0;
    const remote=row?.data??null;
    // First sign-in on this device: when the cloud workspace is still empty,
    // adopt the on-device data as the initial cloud data instead of wiping it.
    // When the cloud already has data it always wins and nothing is written.
    if(remote==null&&this.initialData){
      const local=this.initialData();
      if(local){
        this.onRemote(local);
        this.onInitialData?.(true,null);
        this.edit(local);
        try{await this.flush()}catch{/* drain() already reported the failure; the draft stays pending for retry */}
        return;
      }
    }
    this.onRemote(remote);
    this.onInitialData?.(false,remote);
    this.onStatus('保存済み','');
  }
  edit(data){this.pending=structuredClone(data);if(!this.conflict)this.onStatus('未保存','');}
  async flush(){
    if(this.running)return this.running;
    if(this.conflict)throw new Error('別端末の変更と競合しています。バックアップ後に再読み込みしてください。');
    this.running=this.drain();
    try{await this.running}finally{this.running=null}
  }
  async drain(){
    while(this.pending&&!this.disposed){
      const snapshot=this.pending;this.pending=null;
      this.onStatus('保存中','');
      try{
        const row=await this.write(snapshot,this.revision);
        if(this.disposed)return;
        this.revision=row.revision;
        this.onStatus(this.pending?'未保存':'保存済み','');
      }catch(e){
        if(!this.pending)this.pending=snapshot;
        if(e.code==='40001')this.conflict=true;
        if(!this.disposed)this.onStatus('保存失敗',this.conflict?'別端末で更新されています。この端末の変更は画面に保持しています。JSONバックアップを保存し、再読み込みしてください。':'同期できません。接続を確認して「保存を再試行」を押してください。');
        throw e;
      }
    }
  }
  async refresh(){
    if(this.disposed||this.pending||this.running||this.conflict)return;
    const revision=this.revision;
    const row=await this.read();
    if(this.disposed||this.pending||this.running||revision!==this.revision)return;
    if(row&&row.revision!==this.revision){this.revision=row.revision;this.onRemote(row.data);this.onStatus('保存済み','');}
  }
  get dirty(){return !!(this.pending||this.running)}
  dispose(){this.disposed=true}
}
