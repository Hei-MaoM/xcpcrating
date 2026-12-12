// Tiny local pixel portraits. The same player keeps their animal and palette
// across pagination, school filters, and their profile.
const animals = [
  ['..xx......xx..','..xoxxxxxxox..','..xoowwwwoox..','..xoooooooox..','.xoooooooooox.','.xowwwwwwwwox.','.xwwxwwwwxwwx.','.xwwxwwwwxwwx.','.xwpwwxxwwpwx.','..xwwwxxwwwx..','...xxxxxxxx...','...xoottoox...','..xooowwooox..'],
  ['....xxxxxx....','...xoooooox...','..xoooooooox..','.xoowwoowwoox.','.xowwwwwwwwox.','.xwwxwwwwxwwx.','.xwwxwwwwxwwx.','.xwwwyyyywwwx.','.xwpwwyywwpwx.','.xowwwwwwwwox.','..xooooottox..','..xwwwwwottx..','.xowwwwwwotox.'],
  ['...xx....xx...','..xwwx..xwwx..','..xwwxxxxwwx..','..xwwwwwwwwx..','.xwoowwwwoowx.','.xwoowwwwoowx.','.xwxxwwwwxxwx.','.xwxxwwwwxxwx.','.xwpwwxxwwpwx.','..xwwwwwwwwx..','...xxxxxxxx...','..xooottooox..','..xooowwooox..'],
  ['...xx....xx...','..xoox..xoox..','..xoox..xoox..','..xoox..xoox..','..xooxxxxoox..','.xoooooooooox.','.xooxooooxoox.','.xooxooooxoox.','.xopooxxoopox.','.xoowwwwwwoox.','..xxxxxxxxxx..','..xtttwwtttx..','..xttwwwwttx..'],
  ['..............','....xxxxxx....','...xoooooox...','..xoooooooox..','.xooxxooxxoox.','.xoxwwxxwwxox.','.xwxwxwwxwxwx.','.xwwxwwwwxwwx.','.xxwwwyywwwxx.','..xooowwooox..','...xxxxxxxx...','..xoowwwwoox..','..xowwwwwwox..'],
  ['...xxx..xxx...','..xoooxxooox..','..xoooooooox..','.xoowwoowwoox.','.xowwwwwwwwox.','.xwwxwwwwxwwx.','.xwwxwwwwxwwx.','.xwpwwxxwwpwx.','.xwwwxxxxwwwx.','..xwwwwwwwwx..','...xxxxxxxx...','..xttoooottx..','..xttoooottx..'],
]
const palettes = [
  ['#feeac6','#f7a144','#c65e36'], ['#d8edff','#568fc8','#f39145'],
  ['#e8e3ff','#9b85d3','#7958aa'], ['#d9f4e8','#70c39b','#257e78'],
  ['#ffe1e4','#ec9297','#c76071'], ['#ffedb7','#dfa155','#538d89'],
  ['#d3eeee','#387d87','#ffa54a'], ['#e8e8ed','#737683','#e56f50'],
]
export function Avatar({ player }: { player: string }) {
  let hash = 2166136261
  for (const c of player) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0
  const [bg, o, t] = palettes[hash % palettes.length]
  const colors: Record<string, string> = { x: '#312c36', w: '#fffbef', p: '#ff927c', y: '#ffb237', o, t }
  const paths: Record<string, string> = {}
  animals[(hash >>> 8) % animals.length].forEach((row, y) => [...row].forEach((key, x) => {
    if (key !== '.') paths[key] = (paths[key] ?? '') + `M${x + 2} ${y + 4}h1v1h-1z`
  }))
  return <svg className="avatar" viewBox="0 0 18 18" aria-hidden="true" style={{ background: bg }} shapeRendering="crispEdges">
    {Object.entries(paths).map(([key, d]) => <path key={key} d={d} fill={colors[key]} />)}
  </svg>
}
