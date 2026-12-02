import { render } from '@testing-library/react'
import MyApp from '@/pages/_app'
import { useRouter } from 'next/router'

jest.mock('next/router', () => ({ useRouter: jest.fn() }))
jest.mock('@/hooks/useAdjustStyle', () => () => {})
jest.mock('@/components/ExternalPlugins', () => () => null)
jest.mock('@/components/PWAInstaller', () => () => null)
jest.mock('@/lib/utils/errorHandler', () => ({
  createErrorBoundary: () => ({ children }) => <>{children}</>
}))
jest.mock('@/lib/global', () => ({
  GlobalContextProvider: ({ children }) => <>{children}</>,
  useGlobal: () => ({
    locale: { COMMON: { CATEGORY: '分类', TAGS: '标签' }, NAV: {} }
  })
}))
jest.mock('@/themes/theme', () => ({
  // A dynamic theme may show its loading state without rendering children.
  getBaseLayoutByTheme: () => () => <div data-testid='theme-loading' />
}))
jest.mock('@/lib/utils', () => ({
  getQueryParam: () => '',
  isHttpLink: value => /^https?:\/\//.test(value),
  loadExternalResource: jest.fn()
}))
jest.mock('@/lib/config', () => ({
  siteConfig: (key, fallback) => ({
    LINK: 'https://takedaiori.github.io',
    PATH: '', SUB_PATH: '', FONT_URL: '', LANG: 'zh-CN', TITLE: 'Insignificantia.'
  }[key] ?? fallback)
}))

describe('metadata during dynamic theme loading', () => {
  it.each([
    ['/category/[category]', { category: '知行合一' }, '/category/知行合一'],
    ['/tag/[tag]', { tag: '工具' }, '/tag/工具'],
    ['/category/[category]/page/[page]', { category: '知行合一', page: 2 }, '/category/知行合一/page/2'],
    ['/archive/year/[year]/page/[page]', { year: '2026', archiveYear: '2026', page: 2 }, '/archive/year/2026/page/2'],
    ['/archive/year/[year]/page/[page]', { year: '2024', page: 1 }, '/archive/year/2024/page/1']
  ])('keeps canonical and Open Graph metadata for %s', (route, fields, path) => {
    useRouter.mockReturnValue({ route, pathname: route, asPath: path, query: fields })
    const { container } = render(<MyApp Component={() => null} pageProps={{
      ...fields,
      siteInfo: { title: 'Insignificantia.', description: 'Blog', pageCover: '/cover.png' }
    }} />)
    if (fields.year) {
      expect(container.querySelector('title')).toHaveTextContent(`${fields.year} | Insignificantia.`)
      expect(container.querySelector('meta[property="og:title"]')).toHaveAttribute('content', `${fields.year} | Insignificantia.`)
    }
    expect(container.querySelector('[data-testid="theme-loading"]')).toBeInTheDocument()
    expect(container.querySelector('link[rel="canonical"]')).toHaveAttribute(
      'href', new URL(path, 'https://takedaiori.github.io').href
    )
    expect(container.querySelector('meta[property="og:url"]')).toHaveAttribute(
      'content', new URL(path, 'https://takedaiori.github.io').href
    )
  })
})
