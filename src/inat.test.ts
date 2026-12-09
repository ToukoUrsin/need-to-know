import { describe, expect, it } from 'vitest'
import { parseTarget } from './inat'

const U = 'e041ae3d-1210-43a2-bdc2-8adb42b9e086'
describe('parseTarget: what people paste into /posted', () => {
  it.each([
    ['@Kueda', { login: 'Kueda' }],
    [' kueda ', { login: 'kueda' }],
    ['https://www.inaturalist.org/people/kueda', { login: 'kueda' }],
    ['inaturalist.nz/people/kueda?x=1', { login: 'kueda' }],
    ['https://www.inaturalist.org/es/people/kueda', { login: 'kueda' }],
    ['https://www.inaturalist.org/people/1', { login: '1' }],
    ['https://www.inaturalist.org/observations/1000000', { obs: 1000000 }],
    ['1000000', { obs: 1000000 }],
    ['www.inaturalist.org/observations/1000000#', { obs: 1000000 }],
    ['https://inaturalist.nz/observations/1000000', { obs: 1000000 }],
    ['https://www.inaturalist.org/observations/' + U, { obs: U }],
    [U.toUpperCase(), { obs: U }],
    ['https://www.inaturalist.org/observations?user_id=triiothyrocide&place_id=any', { login: 'triiothyrocide' }],
    ['inaturalist.org/observations?user_id=triiothyrocide', { login: 'triiothyrocide' }],
  ])('%s', (input, want) => expect(parseTarget(input)).toEqual(want))
  it.each(['me@example.com', 'https://example.com/foo', '', '   '])('refuses %j', input => expect(parseTarget(input)).toBeNull())
})
