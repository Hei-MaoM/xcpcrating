import { pinyin } from 'pinyin-pro'
import { normalize, type Directory, type PlayerIndex, type PlayerRow, type Spelling } from './src/lib/search'

const aliases: Record<string, string[]> = {
  北京大学: ['北大', 'pku', 'beida'], 清华大学: ['清华', 'thu', 'tsinghua'], 浙江大学: ['浙大', 'zju'],
  上海交通大学: ['上交', '上海交大', 'sjtu'], 复旦大学: ['复旦', 'fdu'], 南京大学: ['南大', 'nju'],
  中国科学技术大学: ['中科大', '中国科大', 'ustc'], 哈尔滨工业大学: ['哈工大', 'hit'],
  哈尔滨工程大学: ['哈工程', 'heu'], 北京航空航天大学: ['北航', 'buaa'], 北京理工大学: ['北理', '北理工', 'bit'],
  北京邮电大学: ['北邮', 'bupt'], 西安电子科技大学: ['西电', 'xdu'], 电子科技大学: ['成电', 'uestc'],
  华中科技大学: ['华科', '华科大', 'hust'], 武汉大学: ['武大', 'whu'], 西安交通大学: ['西交', '西安交大', 'xjtu'],
  华南理工大学: ['华工', '华南理工', 'scut'], 中山大学: ['中大', 'sysu'], 山东大学: ['山大', 'sdu'],
  四川大学: ['川大', 'scu'], 重庆大学: ['重大', 'cqu'], 厦门大学: ['厦大', 'xmu'], 天津大学: ['天大', 'tju'],
  东南大学: ['东大', 'seu'], 东北大学: ['东大', 'neu'], 大连理工大学: ['大工', 'dlut'],
  杭州电子科技大学: ['杭电', 'hdu'], 西北工业大学: ['西工大', 'nwpu'], 中国人民大学: ['人大', 'ruc'],
  北京师范大学: ['北师大', 'bnu'], 华东师范大学: ['华师大', 'ecnu'], 南开大学: ['南开', 'nku'],
  同济大学: ['同济', 'tongji'], 深圳大学: ['深大', 'szu'], 南方科技大学: ['南科大', 'sustech'],
  吉林大学: ['吉大', 'jlu'], 中南大学: ['中南', 'csu'], 福州大学: ['福大', 'fzu'],
}

function spell(text: string, person = false): Spelling {
  const normal = normalize(text)
  const parts = pinyin(normal, { toneType: 'none', type: 'array', nonZh: 'consecutive', v: true, surname: person ? 'head' : 'off' })
  const full = parts.join('').replace(/\s/g, '')
  const initials = parts.map(s => s[0]).join('')
  return [normal, full, initials, ...(aliases[text] ?? [])]
}

type Contest = { title: string; category: string; slug: string; startAt: string }
export function buildDirectory(schools: Directory['schools'], contests: Contest[], orgs: string[] = []): Directory {
  const names = new Set([...schools.map(s => s.org), ...orgs])
  return {
    schools,
    spellings: Object.fromEntries([...names].map(org => [org, spell(org)])),
    contests: [...contests].sort((a, b) => b.startAt.localeCompare(a.startAt)).map(({ title, slug, category, startAt }) => ({
      title, slug, category, year: startAt.slice(0, 4), spelling: spell(`${title} ${category} ${startAt.slice(0, 4)}`),
    })),
  }
}

export function buildPlayers(rows: PlayerRow[], ratings: Map<string, number>, counts = new Map<string, number>()): PlayerIndex {
  const orgIds = new Map<string, number>()
  const index: PlayerIndex = { orgs: [], rows: [] }
  const seen = new Set<string>()
  for (const [key, name, org, count] of rows) {
    if (seen.has(key)) continue
    seen.add(key)
    if (!orgIds.has(org)) {
      orgIds.set(org, index.orgs.length)
      index.orgs.push([org, spell(org)])
    }
    const [, full, initials] = spell(name, true)
    const row: PlayerIndex['rows'][number] = [name, orgIds.get(org)!, counts.get(key) ?? count, ratings.get(key) ?? null, full, initials]
    if (key !== `${name}@${org}`) row.push(key)
    index.rows.push(row)
  }
  index.rows.sort((a, b) => (b[3] ?? -Infinity) - (a[3] ?? -Infinity) || b[2] - a[2])
  return index
}

/** Remap the popular subset so it carries only the spellings it references. */
export function popularPlayers(index: PlayerIndex, limit = 1000): PlayerIndex {
  const ids = new Map<number, number>()
  const orgs: PlayerIndex['orgs'] = []
  const rows = index.rows.slice(0, limit).map(row => {
    if (!ids.has(row[1])) {
      ids.set(row[1], orgs.length)
      orgs.push(index.orgs[row[1]])
    }
    const copy: typeof row = [...row]
    copy[1] = ids.get(row[1])!
    return copy
  })
  return { orgs, rows }
}
