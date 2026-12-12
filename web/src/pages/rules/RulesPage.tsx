import { Link } from 'react-router-dom'
import { RuleDraw } from '../../components/ui'

/** 选手分使用 blend_v2.json 的冻结参数，学校榜与选手分共用 blend_features.py 的表现尺度。 */
export default function RulesPage() {
  return (
    <div className="page-enter rules">
      <section className="wrap phead">
        <span className="eyebrow eyebrow--oxford">计分方法</span>
        <h1 className="display">积分规则</h1>
        <p className="subtle">
          正式参赛榜上的个人积分就是 BlendRating v2.0 的预测分。榜单按最新比赛日的次日零点（北京时间）计算。
        </p>
      </section>

      {/* 选手榜 */}
      <section className="wrap" style={{ paddingTop: 16, paddingBottom: 56 }}>
        <div className="section-label">
          <span className="eyebrow">选手积分</span>
          <RuleDraw className="section-label__rule" />
        </div>
        <p className="rules-lead">
          两榜共用 <b>blend-v2</b> 的冻结参数，各自独立计算基础期望、个人历史和学校先验。
          只有在计算时点之前开赛的比赛才会纳入。
        </p>
        <div className="rules-grid">
          <div className="spec-card">
            <h4 className="spec-card__h">正式参赛（默认）</h4>
            <p className="spec-card__p">排除打星队，按正式参赛队伍重排名次。选手的打星场次不计入个人历史。</p>
          </div>
          <div className="spec-card">
            <h4 className="spec-card__h">全部参赛</h4>
            <p className="spec-card__p">打星队也参与排名和计分。同一位选手在两榜的积分可能不同。</p>
          </div>
        </div>

        <p className="formula-cap">① 个人分如何计算</p>
        <div className="formula-stack">
          <div className="frow">
            <span className="frow__label">主分</span>
            <div className="frow__eq serif">主分 = Q(0.43 × H + 0.57 × F)</div>
          </div>
          <div className="frow">
            <span className="frow__label">个人分 R</span>
            <div className="frow__eq serif">R = Q(0.93 × 主分 + 0.07 × C)</div>
          </div>
        </div>
        <div className="legend-grid">
          <div><b>H</b>历史分，综合基础期望、历次表现和参赛经历等 18 个特征</div>
          <div><b>F</b>近期状态分，近期比赛的表现权重更高</div>
          <div><b>C</b>补充分，使用含解题表现、过往队友和赛场强度在内的 52 个特征</div>
          <div><b>Q</b>保留两位小数。H、F、C 也各自保留两位小数后再合成</div>
        </div>
        <p className="rules-lead">
          模型根据名次在全场的相对位置衡量表现，并列时取并列区间的中点。历史表现按赛事级别加权，随时间衰减。
          网络预选赛计入近期网赛统计的概率在赛后第 75 至 165 天从 100% 平滑降至零。
          即使本人没有新的比赛，时间推移或同校队伍的新成绩也可能改变个人分。
        </p>

        <p className="formula-cap">② 赛前如何预测队伍排名</p>
        <p className="rules-lead">
          两榜按北京时间划分比赛日，分别冻结赛前个人分。<strong>同日各场只使用当天零点前的比赛记录</strong>，当天赛果不影响当天的预测。
          用归一化 LSE400 聚合个人分，按未舍入的队伍分从高到低排名。
        </p>
        <div className="formula-stack">
          <div className="frow">
            <span className="frow__label">队伍分 T</span>
            <div className="frow__eq serif">T = 400 × log<sub>10</sub>( (Σ 10^(R<sub>i</sub> / 400)) / n )</div>
          </div>
        </div>
        <p className="rules-lead">
          只对<strong>已有个人分的队员</strong>求和，n 为这些队员的人数。例如两人各 1600 分，第三人缺分，
          队伍分仍为 1600。全队缺分时不参与预测排名。
        </p>
      </section>

      {/* 内部基础期望 */}
      <section className="band--2">
        <div className="wrap" style={{ paddingTop: 56, paddingBottom: 56 }}>
          <div className="section-label">
            <span className="eyebrow">内部基础期望 E</span>
            <RuleDraw className="section-label__rule" />
          </div>
          <p className="rules-lead">
            E 从 1400 起步，是计算个人分 R 的一项输入。每场比赛先根据赛前 E 和实际名次反推队伍表现分 P，
            再用同一个 P 更新符合条件的队员各自的 E。
          </p>

          <p className="formula-cap">① 从队伍名次反推表现分</p>
          <div className="formula-stack">
            <div className="frow">
              <span className="frow__label">基础强度 B</span>
              <div className="frow__eq serif">B = LSE400(队员的赛前 E)，首次参赛的队员按 1400 计算</div>
            </div>
            <div className="frow">
              <span className="frow__label">期望名次</span>
              <div className="frow__eq serif">g(x) = 0.5 + Σ 1 / (1 + 10^((x − B<sub>j</sub>) / 400))</div>
            </div>
            <div className="frow">
              <span className="frow__label">表现分 P</span>
              <div className="frow__eq serif">g(P) = √(g(B) × 实际名次)</div>
            </div>
          </div>
          <p className="rules-lead">
            计算 E 时，先排除全员都不符合下表更新条件的队伍，再重排名次。
            求和范围为剩余全部队伍（含本队），B<sub>j</sub> 为第 j 队的基础强度。
          </p>

          <p className="formula-cap">② 更新每位计分选手的 E</p>
          <div className="formula-stack">
            <div className="frow">
              <span className="frow__label">步长 k</span>
              <div className="frow__eq serif">k = min(0.85, 0.40 × w × (1 + 0.6 × 0.5<sup>t</sup>))</div>
            </div>
            <div className="frow">
              <span className="frow__label">个人调整</span>
              <div className="frow__eq serif">调整 = k × (P − E)</div>
            </div>
            <div className="frow">
              <span className="frow__label">达预期保护</span>
              <div className="frow__eq serif">实际名次 ≤ 按 B 降序排出的名次 ⇒ 调整 = max(调整, 0)</div>
            </div>
            <div className="frow">
              <span className="frow__label">全场平移</span>
              <div className="frow__eq serif">平移量 = (净注入额 − Σ 调整) / 本场计分人数</div>
            </div>
            <div className="frow">
              <span className="frow__label">更新</span>
              <div className="frow__eq serif">E ← E + 调整 + 平移量</div>
            </div>
          </div>
          <p className="rules-lead">
            t 为该选手此前实际更新 E 的场次，w 为比赛权重。达预期保护只作用于平移前的调整，
            平移后 E 仍可能下降。
          </p>
          <div className="board-card" style={{ marginTop: 22 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>级别</th>
                  <th className="right">权重 w</th>
                  <th className="right">净注入额</th>
                  <th>更新 E 的条件</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>决赛</b></td>
                  <td className="right score-strong">1.5×</td>
                  <td className="right">20000</td>
                  <td className="muted">无门槛</td>
                </tr>
                <tr>
                  <td><b>区域赛</b></td>
                  <td className="right score-strong">1.3×</td>
                  <td className="right">15000</td>
                  <td className="muted">无门槛</td>
                </tr>
                <tr>
                  <td><b>邀请赛</b></td>
                  <td className="right">0.8×</td>
                  <td className="right">10000</td>
                  <td className="muted">赛前 E &lt; 2000</td>
                </tr>
                <tr>
                  <td><b>省赛</b></td>
                  <td className="right">0.7×</td>
                  <td className="right">0</td>
                  <td className="muted">赛前 E &lt; 1800</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="rules-lead">
            网络预选赛按区域赛更新 E，女生专场和高职专场按省赛处理。
            门槛只限制 E 的更新。即使赛前 E 达到门槛，模型仍会记录该场表现，因此个人分 R 可能变化。
            整场标记为 <b>unrated</b> 时只记录出场，不更新 E 或表现历史。
          </p>
        </div>
      </section>

      {/* 奖牌 */}
      <section className="wrap" style={{ paddingTop: 56, paddingBottom: 64 }}>
        <div className="section-label">
          <span className="eyebrow">奖牌统计</span>
          <RuleDraw className="section-label__rule" />
        </div>
        <p className="rules-lead">
          奖牌依据 <b>algoux / standard-ranklist</b> 规范逐段读取各场的金 / 银 / 铜分界，仅统计正式排名。
          未声明分界时采用 ICPC 默认：金牌为正式参赛人数前 <span className="tnum">10%</span>（向上取整），
          银牌为金牌数 2 倍、铜牌 3 倍。<strong>网络预选赛是资格赛、不颁奖牌</strong>，因此计分但不计入奖牌统计。
        </p>
      </section>

      {/* 学校榜 */}
      <section className="band--2">
        <div className="wrap" style={{ paddingTop: 56, paddingBottom: 56 }}>
          <div className="section-label">
            <span className="eyebrow">学校榜</span>
            <RuleDraw className="section-label__rule" />
          </div>
          <p className="rules-lead">
            每场从有队员名单且有提交的正式队中，选出<strong>各校名次最好的一队</strong>。
            符合条件的学校不足两所或比赛作废时，整场不计分。
          </p>

          <p className="formula-cap">① 校排与单场表现分</p>
          <p className="rules-lead">
            <strong>校排</strong>按各校最佳队的名次在学校间重排，并列时按 1、2、2、4 排名。
            <strong>单场表现分</strong>看最佳队在全场有提交的正式队中的名次，与选手 v2 共用同一表现尺度。
          </p>
          <div className="formula-stack">
            <div className="frow">
              <span className="frow__label">队排换算</span>
              <div className="frow__eq serif">z = Φ<sup>−1</sup>(1 − (a + b / 2) / N)</div>
            </div>
            <div className="frow">
              <span className="frow__label">按档位调整</span>
              <div className="frow__eq serif">s = 中心 + 尺度 × z</div>
            </div>
            <div className="frow">
              <span className="frow__label">单场表现分</span>
              <div className="frow__eq serif">表现分 = 1500 + 300 × s</div>
            </div>
          </div>
          <div className="legend-grid">
            <div><b>N</b>全场有提交的正式队总数，同校多队分别计入</div>
            <div><b>a</b>排在该队之前的队伍数</div>
            <div><b>b</b>与该队并列的队伍数（含本队），按并列区间中点计算</div>
            <div><b>Φ<sup>−1</sup></b>标准正态分布的分位数函数</div>
          </div>
          <div className="board-card" style={{ marginTop: 22 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>档位</th>
                  <th className="right">中心</th>
                  <th className="right">尺度</th>
                  <th className="right">档位权重</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>网络预选赛</b></td>
                  <td className="right">0</td>
                  <td className="right">1</td>
                  <td className="right">1</td>
                </tr>
                <tr>
                  <td><b>区域赛</b></td>
                  <td className="right">0.8</td>
                  <td className="right">0.85</td>
                  <td className="right">1.3</td>
                </tr>
                <tr>
                  <td><b>决赛</b></td>
                  <td className="right">1.6</td>
                  <td className="right">0.75</td>
                  <td className="right">1.5</td>
                </tr>
                <tr>
                  <td><b>邀请赛</b></td>
                  <td className="right">0.25</td>
                  <td className="right">0.85</td>
                  <td className="right">0.7</td>
                </tr>
                <tr>
                  <td><b>省赛</b></td>
                  <td className="right">−0.1</td>
                  <td className="right">0.85</td>
                  <td className="right">0.6</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="rules-lead">
            区域赛中比赛 ID 含 <code>preliminary</code> 的场次按网络预选赛计算。
            表中权重用于汇总历场表现，与更新基础期望 E 的权重分开计算。
          </p>

          <p className="formula-cap">② 按赛季汇总学校评分</p>
          <p className="rules-lead">
            每个赛季从北京时间 8 月 1 日起至次年 7 月 31 日止。以<strong>该校最近一场计分比赛所在赛季</strong>为基准，
            k 表示每场比赛与基准赛季相差的赛季数。
          </p>
          <div className="formula-stack">
            <div className="frow">
              <span className="frow__label">单场权重</span>
              <div className="frow__eq serif">w = 档位权重 × (0.1 + 0.9 × 0.5<sup>k</sup>)</div>
            </div>
            <div className="frow">
              <span className="frow__label">学校评分</span>
              <div className="frow__eq serif">Rating = 1500 + 300 × Σ(w × s) / (0.35 + Σw)</div>
            </div>
          </div>
          <p className="rules-lead">
            同赛季的比赛保留原档位权重的 100%，相差一个赛季保留 55%，相差两个赛季保留 32.5%。
            <strong>10% 的下限只适用于原档位权重</strong>，单场比赛在最终评分中的占比仍取决于总权重。
          </p>
          <p className="rules-lead">
            学校初始分为 1500，先验权重为 0.35。没有新计分比赛时，即使跨赛季，评分也保持不变。
            各校独立更新，分数变化之和不要求为零。
          </p>
          <p className="rules-lead">
            学校榜只用历史赛果，不使用学校当前名单或选手积分。选手模型的<strong>学校先验</strong>汇总同校各队的历史表现，
            时间权重每 500 天减半，与公开学校榜独立计算，互不依赖。
          </p>
        </div>
      </section>

      {/* 结尾 */}
      <section className="wrap" style={{ paddingTop: 24, paddingBottom: 80 }}>
        <div className="rules-end">
          <p>
            数据来源于 <b>algoux / srk-collection</b> 的公开成绩，按时间顺序逐场回放生成。
            可在选手页或学校页查阅逐场积分变化。
          </p>
          <Link to="/" className="btn">
            查看榜单
          </Link>
        </div>
      </section>
    </div>
  )
}
