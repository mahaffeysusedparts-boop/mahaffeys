import { describe, expect, it } from 'vitest';
import type { PoolClient } from 'pg';
import { evidenceCameraChoices, preserveEvidenceMappings, validateEvidenceMappings } from './scaleEvidenceConfig';
const cameras = [{id:'load-camera',isActive:true},{id:'truck-camera',isActive:true},{id:'paused-camera',isActive:false}];
describe('scale evidence mappings',() => {
  it('defaults legacy mappings to unconfigured and allows shared cameras',() => {
    expect(validateEvidenceMappings({},cameras)).toEqual({});
    expect(validateEvidenceMappings({load:'load-camera',vehicle:'truck-camera',plate:'truck-camera'},cameras)).toEqual({load:'load-camera',vehicle:'truck-camera',plate:'truck-camera'});
  });
  it('rejects destinations, unknown or disabled cameras and invalid categories',() => {
    for (const value of [{load:'http://192.168.1.150/shot'}, {plate:'missing'}, {vehicle:'paused-camera'}, {seller:'load-camera'}, {load:''}]) expect(() => validateEvidenceMappings(value,cameras)).toThrow();
    expect(validateEvidenceMappings({load:'adc-front'},[...cameras,{id:'adc-front',isActive:true}])).toEqual({load:'adc-front'});
    expect(() => validateEvidenceMappings({load:'adc-missing'},cameras)).toThrow();
  });
  it('offers saved local cameras and active Alarm.com cameras to the scale', () => {
    expect(evidenceCameraChoices(
      [{id:'local',name:'Local',isActive:true},{id:'paused',name:'Paused',isActive:false},{id:'adc-old',name:'Old cloud row',isActive:true,provider:'ALARM_COM'}],
      [{deviceId:'front',name:'Front Door',isActive:true},{deviceId:'off',name:'Off',isActive:false}],
    )).toEqual([{id:'local',name:'Local',isActive:true},{id:'adc-front',name:'Front Door',isActive:true}]);
  });
  it('offers the live Alarm.com cameras by display name and lets a scale save one', () => {
    const live = [
      ['a-front','A-Front'],['b-front-left','B-Front Left'],['c-front-right','C-Front Right'],
      ['d-left-side','D-Left Side'],['e-right-side','E-Right Side'],['f-back','F-Back'],
      ['h-shed','H-Shed'],['i-lobby','I-Lobby'],['j-warehouse','J-Warehouse'],['l-tire-shed','L-Tire Shed'],
    ] as const;
    const choices = evidenceCameraChoices(
      [{id:'local',name:'Scale Overview',isActive:true}],
      [],
      live.map(([src,name]) => ({src,name})),
    );
    expect(choices).toEqual([
      {id:'local',name:'Scale Overview',isActive:true},
      ...live.map(([src,name]) => ({id:`bridge-${src}`,name,isActive:true})),
    ]);
    expect(validateEvidenceMappings({load:'bridge-h-shed',vehicle:'bridge-a-front',plate:'bridge-l-tire-shed'},choices)).toEqual({
      load:'bridge-h-shed',vehicle:'bridge-a-front',plate:'bridge-l-tire-shed',
    });
    expect(() => validateEvidenceMappings({load:'bridge-not-live'},choices)).toThrow();
  });
  it('preserves acknowledged mappings against stale whole-settings updates',async () => {
    const client = {query:async () => ({rows:[{value:{scales:[{id:'truck',evidenceCameras:{load:'load-camera'}}]}}]})} as unknown as PoolClient;
    const incoming = {yardName:'New name',scales:[{id:'truck',name:'Renamed scale',evidenceCameras:{load:'truck-camera'}},{id:'new-scale',evidenceCameras:{plate:'truck-camera'}}]};
    expect(await preserveEvidenceMappings(client,incoming)).toEqual({yardName:'New name',scales:[{id:'truck',name:'Renamed scale',evidenceCameras:{load:'load-camera'}},{id:'new-scale'}]});
    expect(incoming.scales[0].evidenceCameras.load).toBe('truck-camera');
  });
});
