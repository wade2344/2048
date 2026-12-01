import { expect, test } from 'vitest'
import { downloadJSON, importActions, runRecording } from './run-recording'

test('recordings and bug reports exceeding the action limit are rejected before download', () => {
  const recording = runRecording(1,Array(importActions+1).fill({type:'ENTER_LEVEL'}))
  for (const data of [recording,{recording}]) {
    expect(() => downloadJSON(data,'test.json')).toThrow('10000 步')
  }
})
