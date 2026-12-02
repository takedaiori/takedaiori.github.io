import { compactListPageData } from '@/lib/utils/listPageData'
import { postYear } from '@/lib/utils/readingNavigation'

test('keeps list presentation, year filtering and links without duplicating archive or assets', () => {
  const post = { id: 'one', slug: 'article/one', href: '/article/one', type: 'Post', title: 'One', summary: 'Summary', category: ['WPD Archive'], publishDate: 1704067200000, publishDay: '2024-01-01', pageCoverThumbnail: 'large-cover', blockMap: { block: 'large-content' } }
  const props = { posts: [post], archivePosts: { '2024-01': [post] }, allNavPages: [post], allLinkPages: [{ id: 'notice', slug: 'notice' }], postCount: 45, page: 2, category: 'WPD Archive' }
  const result = compactListPageData(props, 'insignificantia')
  expect(result.posts[0]).toMatchObject({ title: 'One', summary: 'Summary', href: '/article/one', category: ['WPD Archive'] })
  expect(postYear(result.posts[0])).toBe('2024')
  expect(result).toMatchObject({ page: 2, postCount: 45, category: 'WPD Archive' })
  expect(result.archivePosts).toBeUndefined()
  expect(result.posts[0].blockMap).toBeUndefined()
  expect(result.allNavPages).toEqual([])
  expect(compactListPageData(props, 'insignificantia', true).allNavPages[0].href).toBe('/article/one')
  expect(result.allLinkPages).toEqual([])
  expect(props.archivePosts).toBeDefined()
  expect(post.blockMap).toBeDefined()
  expect(compactListPageData(props, 'other')).toBe(props)
})


test('keeps notice link destinations while excluding unrelated site links', () => {
  const props = { notice: { href: '/aabbccddeeff00112233445566778899' }, allLinkPages: [
    { id: 'aabbccdd-eeff-0011-2233-445566778899', href: '/article/notice-target' },
    { id: 'other', href: '/article/other' }
  ] }
  expect(compactListPageData(props, 'insignificantia').allLinkPages).toEqual([props.allLinkPages[0]])
})

test('keeps search matches, homepage cards and optional navigation without duplicate indexes', () => {
  const posts = [
    { id: 'a', title: 'Alpha', summary: 'first summary', category: ['Games'], tags: ['AI'], results: ['matched excerpt'] },
    { id: 'b', title: 'Beta', summary: 'second summary', category: ['Food'], tags: ['Cooking'] }
  ]
  const props = { allPages: posts, posts, latestPosts: posts, siteInfo: { title: 'Blog' },
    allNavPages: posts, allLinkPages: posts }
  const result = compactListPageData(props, 'insignificantia', false, { keepSearchResults: true })
  expect(compactListPageData(props, 'insignificantia').posts[0].results).toBeUndefined()
  const search = (items, query) => items.filter(p =>
    [p.title, p.summary, ...(p.category || []), ...(p.tags || [])].join(' ').toLowerCase().includes(query)
  ).map(p => p.id)
  for (const term of ['alpha', 'summary', 'games', 'cooking']) {
    expect(search(result.posts, term)).toEqual(search(posts, term))
  }
  expect(result.posts[0].results).toEqual(['matched excerpt'])
  expect(result.latestPosts).toBe(posts)
  expect(result.siteInfo).toBe(props.siteInfo)
  expect(result.allPages).toBeUndefined()
  expect(props.allPages).toBe(posts)
  expect(compactListPageData(props, 'insignificantia', true).allNavPages).toHaveLength(2)
  expect(compactListPageData(props, 'other')).toBe(props)
})
