import { act, renderHook } from '@testing-library/react'
import { STORAGE_PREFIX, readStored, usePersistentState, writeStored } from './storage'

describe('storage', () => {
  it('round-trips values under the namespaced key', () => {
    writeStored('x', { a: 1 })
    expect(localStorage.getItem(STORAGE_PREFIX + 'x')).toBe('{"a":1}')
    expect(readStored('x', null)).toEqual({ a: 1 })
  })

  it('returns the fallback for missing or corrupt values', () => {
    expect(readStored('missing', 42)).toBe(42)
    localStorage.setItem(STORAGE_PREFIX + 'bad', '{not json')
    expect(readStored('bad', 'fb')).toBe('fb')
  })

  it('usePersistentState persists updates and restores them', () => {
    const { result } = renderHook(() => usePersistentState('count', 0))
    act(() => result.current[1](5))
    expect(readStored('count', 0)).toBe(5)
    const again = renderHook(() => usePersistentState('count', 0))
    expect(again.result.current[0]).toBe(5)
  })
})
