import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { SearchBox } from './SearchBox'
import { Icon } from './Icon'
import logo from '../../xcpc.svg?inline'

const sections = [
  ['/', '选手榜', 'player'], ['/schools', '学校榜', 'school'],
  ['/contests', '比赛', 'contest'], ['/setters', '出题组', 'setter'],
  ['/problems', '题库'], ['/rules', '规则'],
]

export function Brand() {
  return <Link to="/" className="brand" aria-label="XCPC Rating 首页">
    <img width="36" height="36" alt="" src={logo} />
    <span>XCPC <b>Rating</b></span>
  </Link>
}

export function TopBar() {
  const { pathname } = useLocation()
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem('xcpc-theme', dark ? 'dark' : 'light') } catch { /* Private browsing */ }
  }, [dark])
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector('.nav .is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pathname])
  const label = dark ? '切换浅色模式' : '切换深色模式'
  return <header className="topbar">
    <div className="wrap topbar__inner">
      <Brand />
      <nav className="nav" aria-label="主导航">
        {sections.map(([url, title, detail]) => {
          const active = pathname === url || (url !== '/' && pathname.startsWith(`${url}/`)) || (detail && pathname.startsWith(`/${detail}/`))
          return <Link to={url} key={url} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>{title}</Link>
        })}
      </nav>
      <SearchBox />
      <button className="theme-button" type="button" title={label} aria-label={label} onClick={() => setDark(!dark)}>
        <Icon name={dark ? 'sun' : 'moon'} size={20} />
      </button>
    </div>
  </header>
}
