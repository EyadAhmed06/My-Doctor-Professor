import { UsersService } from './users.service';

describe('Two automatic student devices and selected replacement', () => {
  function fixture(active = 2, requestClient = 'new') {
    const query = jest.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('SELECT * FROM device_access_requests')) return [{ id:'request', client_device_id:requestClient, proposed_public_key_jwk:{}, status:'PENDING' }];
      if (sql.includes("FROM trusted_devices WHERE user_id=$1 AND status='ACTIVE'")) return Array.from({length:active},(_,i)=>({id:`device-${i}`,client_device_id:`client-${i}`}));
      if (sql.includes('INSERT INTO trusted_devices')) return [{id:'replacement'}];
      return [];
    });
    const service = new UsersService({} as any,{} as any,{} as any,{} as any,{} as any,{transaction:async cb=>cb({query})} as any);
    return {service,query};
  }
  it('replaces only the selected device and its sessions, keeping capacity two', async () => {
    const {service,query}=fixture();
    await service.approveDeviceAccessRequest('user','request','admin',false,'device-1');
    const revokes=query.mock.calls.filter(([sql])=>sql.startsWith('UPDATE trusted_devices')||sql.startsWith('UPDATE auth_sessions'));
    expect(revokes).toHaveLength(2);
    for (const [sql,params] of revokes) {
      expect(sql).toMatch(/(?:trusted_device_id|id)=\$2/);
      expect(params).toEqual(['user','device-1']);
    }
    expect(query.mock.calls.some(([sql])=>sql.includes('max_active_devices=2'))).toBe(true);
    expect(query.mock.calls.some(([sql])=>sql.includes('max_active_devices=1'))).toBe(false);
  });
  it.each([undefined,'another-users-device'])('rejects a missing or foreign replacement target: %s',async target=>{
    const {service,query}=fixture();
    await expect(service.approveDeviceAccessRequest('user','request','admin',false,target)).rejects.toThrow();
    expect(query.mock.calls.some(([sql])=>sql.startsWith('UPDATE')||sql.startsWith('INSERT'))).toBe(false);
  });
  it('cannot replace an unrelated device when the request changes an existing browser key',async()=>{
    const {service,query}=fixture(2,'client-0');
    await expect(service.approveDeviceAccessRequest('user','request','admin',false,'device-1')).rejects.toThrow('own existing device');
    expect(query.mock.calls.some(([sql])=>sql.startsWith('UPDATE'))).toBe(false);
  });
  it('disables the old approve-second path',async()=>{
    const {service,query}=fixture();
    await expect(service.approveDeviceAccessRequest('user','request','admin',true)).rejects.toThrow('automatically');
    expect(query).not.toHaveBeenCalled();
  });
  it.each([[1,1,true],[2,1,false],[2,2,true]])('capacity %i with %i sessions blocks=%s', async (limit,count,blocked) => {
    const builder={where:jest.fn().mockReturnThis(),andWhere:jest.fn().mockReturnThis(),getCount:jest.fn().mockResolvedValue(count)};
    const service=new UsersService({} as any,{} as any,{} as any,{} as any,{createQueryBuilder:()=>builder} as any,{query:async()=>[{max_active_devices:limit}]} as any);
    expect(await service.hasActiveSession('user')).toBe(blocked);
  });
  it('ends only the same device earlier sessions when it signs in again', async () => {
    const builder:any={};
    for (const step of ['update','set','where']) builder[step]=jest.fn().mockReturnValue(builder);
    builder.execute=jest.fn().mockResolvedValue({affected:1});
    const service=new UsersService({} as any,{} as any,{} as any,{} as any,{createQueryBuilder:()=>builder} as any,{} as any);
    await service.revokeDeviceSessions('user','device-1');
    expect(builder.where).toHaveBeenCalledWith(expect.stringContaining('trusted_device_id = :trustedDeviceId'),{userId:'user',trustedDeviceId:'device-1'});
  });
});
