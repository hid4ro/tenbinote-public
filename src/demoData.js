import {EMPTY, normalize, WEIGHTS} from './core.js';
import {makeSamples} from './samples.js';

import {isDemo, storageKey} from './mode.js';

export const STORE = storageKey(isDemo ? 'career-decision-lab-v38-local' : 'tenbin-workspace');
export const emptyWorkspace = () => prepareWorkspace(EMPTY);
export const AXES = Object.entries(WEIGHTS);
export const COLORS = ['#6D5EF5', '#FF7A45', '#12B3A8'];
export const STANDARD_WEIGHTS = Object.fromEntries(AXES.map(([key]) => [key, 20]));

const SEED_VERSION = 2;

function question(q, head, keys, steps, ans, warn, fav = false) {
  return {q, head, keys, flow: steps.join('\n'), ans, warn, fav};
}

const roleQuestions = {
  'sample-alpha': [
    question('取り込み後にデータの欠損が見つかったらどうしますか？',
      '欠損の範囲を確かめ、元のデータから安全に復旧する。',
      ['影響範囲', '取込ログ', '再処理'], ['対象の期間を特定', '元データと取込ログを確認', '再処理して結果を検証'],
      'まず対象の期間と利用者への影響を確認します。元データと取込ログを照合し、入力側と処理側を切り分けます。再実行で重複が出ないことを確かめ、復旧後は検知の条件を見直します。',
      '再実行の前に重複と下流への影響を確認する。', true),
    question('集計表の数字が利用部門の想定と違うとき、何を確認しますか？',
      '同じ条件で比較できるよう、指標の定義からそろえる。',
      ['指標の定義', '集計期間', '照合'], ['利用部門の想定を聞く', '集計条件を照合する', '差分を少量のデータで再現する'],
      'まず利用部門が想定した数字の計算方法を聞きます。期間の境界や除外条件を並べ、違っている条件を絞ります。少量の検証用データで差を再現し、修正か定義の明文化かを相談します。',
      '期待値との違いをすぐに処理の不具合と決めつけない。'),
  ],
  'sample-beta': [
    question('現場から複数の改善依頼が来たら、どう順番を決めますか？',
      '現場の停止リスクと依頼の締切をそろえて比べる。',
      ['影響度', '締切', '暫定対応'], ['依頼の背景を確認', '停止リスクと代替手段を比較', '着手順と理由を共有'],
      '最初に、依頼ごとに作業が止まるか、締切があるかを聞きます。暫定手順があるものは、その手順で支障が出ない期間も確認します。着手順と見込み時期を依頼元に共有し、事情が変われば見直します。',
      '依頼の声の大きさだけで優先度を決めない。', true),
    question('在庫台帳を改修するとき、現場への影響をどう抑えますか？',
      '操作と集計の両方を少人数で試してから広げる。',
      ['現場の手順', '試行', '切り戻し'], ['既存の操作を確認', '少人数で新手順を試す', '切り戻しを用意して展開'],
      '現場の担当者に、入力から棚卸しまでの手順を見せてもらいます。検証用の台帳で数件を入力し、集計結果と操作の流れを確認します。切り戻す条件を決め、繁忙日を避けて展開します。',
      '入力画面に加え、棚卸し時の集計も確認する。'),
  ],
  'sample-gamma': [
    question('点検で普段と違う振動に気づいたら、どう動きますか？',
      '安全を確保し、発生条件と点検記録を共有する。',
      ['安全手順', '発生条件', '点検履歴'], ['停止基準を確認', '運転条件と変化を記録', '保全担当と次の点検を決める'],
      '設備の停止が必要か、まず現場の安全基準に沿って確認します。運転条件と振動が変わった箇所を記録し、過去の点検票と照合します。判断に迷う場合は担当者に引き継ぎ、次の点検時期を相談します。',
      '判断できないまま単独で設備に触らない。', true),
  ],
  'sample-delta': [
    question('実機でだけセンサー値が乱れたら、どう切り分けますか？',
      '再現条件を残し、計測と制御のどこで値が変わったかを見る。',
      ['再現条件', '計測ログ', '一要因ずつ比較'], ['装置と動作条件を控える', '計測値と処理後の値を比べる', '条件を一つずつ変えて試す'],
      '装置の構成と搬送速度、乱れが起きた時刻を控えます。元の計測値と制御側で受け取った値を比べ、差が出る位置を絞ります。安全な検証環境で条件を一つずつ変え、再現した条件をチームに共有します。',
      '原因が分かるまでは複数の設定を同時に変えない。', true),
    question('異常停止の仕様を決めるとき、何を確認しますか？',
      '停止条件と再開条件を運用担当と明確にする。',
      ['停止条件', '復帰手順', '境界値', '実機検証'], ['異常の種類を整理', '停止と再開の条件を決める', '境界値を含めて検証', '運用手順を確認'],
      '最初にどの異常で停止し、誰が再開を判断するかを確認します。判定の境界付近と、センサーの値が途切れた場合を検証に含めます。現場で表示される情報も確認し、復帰手順を運用担当と合わせます。',
      '停止に加え、意図しない再開を防ぐ条件も見る。'),
    question('試作機を使える時間が短い場合、どう検証を組みますか？',
      '机上で確認できる項目を先に済ませ、実機固有の試験を優先する。',
      ['検証計画', '優先順位', '計測準備'], ['検証項目を分ける', '必要なログを事前に決める', '実機でしか見られない項目から試す'],
      '事前に模擬入力で確認できる項目と、実機固有の項目を分けます。実機の時間は、搬送速度やセンサー位置に依存する試験に割り当てます。必要なログを準備し、結果と残った項目を次の担当者に渡します。',
      '試験結果と装置の設定を一緒に残す。'),
  ],
  'sample-epsilon': [
    question('接続できないという連絡を受けたら、最初に何を聞きますか？',
      '影響が端末だけか拠点全体かを早めに切り分ける。',
      ['発生時刻', '対象端末', '影響範囲'], ['表示と発生時刻を聞く', '他端末の状況を確認', '対応履歴を残して引き継ぐ'],
      '利用者に、表示された内容といつから起きたかを尋ねます。同じ拠点の他の端末でも起きているかを確認します。分かった範囲と試した操作を記録し、必要なら運用担当に引き継ぎます。',
      'パスワードの共有を求めない。', true),
  ],
  'sample-zeta': [
    question('資材の入荷が遅れると分かったら、どう計画を見直しますか？',
      '不足する工程を特定し、納期を守れる選択肢を比較する。',
      ['在庫数', '工程順', '出荷期限'], ['在庫と入荷見込みを確認', '工程の入替え案を比べる', '変更点と判断期限を共有'],
      '在庫と入荷見込みを確認し、止まりそうな工程を洗い出します。先に作れる品目や分割出荷の可否を、製造と出荷の担当者に確認します。影響する納期と判断期限を共有し、合意した案を生産表に反映します。',
      '代替材を使う場合は、仕様の承認を先に取る。', true),
  ],
  'sample-eta': [
    question('見積承認の入力ミスを減らすには何から始めますか？',
      '入力のどこで迷うかを確認し、承認前に差分を見られるようにする。',
      ['操作観察', '差分表示', '検証用データ'], ['誤りが出る操作を観察', '小さな改善案を作る', '同じ作業で改善前後を比較'],
      '入力から承認までの手順を聞き、どの項目で誤りが出るかを絞ります。変更した項目が承認前に分かる画面を小さく試作します。検証用の見積で確認しやすさと操作時間を比べます。',
      '確認画面を増やしたときの作業時間も見る。', true),
    question('公開後に検索画面が遅いという声が来たらどうしますか？',
      '検索条件と遅い処理を特定し、対処後も同じ条件で計測する。',
      ['検索条件', '処理時間', '再計測'], ['遅くなる条件を聞く', '処理時間の内訳を測る', '修正前後を同じ条件で比較'],
      '問い合わせから検索条件と発生頻度を確認します。検証環境で同じ条件を再現し、画面と検索処理の時間を別々に測ります。対処後も同じ条件で測り、検索結果に差がないかを確認します。',
      '速さと合わせて検索結果の正しさも確認する。'),
    question('これまでに担当した業務アプリの改修を一つ説明してください。',
      '利用者が困っていた操作と、自分が担当した変更を具体的に話す。',
      ['利用者の課題', '担当範囲', '検証'], ['改修前の課題を説明', '自分が担当した変更を示す', '確認した結果を伝える'],
      '入力欄を見落としやすい申請画面の改修を担当しました。利用者からつまずく箇所を聞き、必須項目の説明とエラー表示を見直しました。変更前後で同じ申請を試し、入力漏れが起きたときに修正箇所が分かることを確認しました。',
      'チーム全体の成果と、自分が担当した作業を分けて説明する。'),
  ],
  'sample-theta': [
    question('試作したノートの開閉がしにくいと言われたら、どう調べますか？',
      '使いにくさが出る操作を観察し、条件をそろえて試作を比べる。',
      ['操作観察', '試作比較', '耐久性'], ['つまずく操作を観察', '部品の違いを一つずつ比較', '操作性と耐久性を確かめる'],
      'どの持ち方や向きで開閉しにくいかを観察します。留め具の形状など、変更点を一つに絞った試作を比べます。開閉のしやすさが改善した案は、繰り返し使ったときの状態も確認します。',
      '操作性を上げた変更が耐久性に与える影響も見る。', true),
  ],
  'sample-iota': [
    question('前回の点検記録に不足があったら、次の整備に向けてどう対応しますか？',
      '不足している項目を明示し、担当者と次回の確認内容をそろえる。',
      ['記録の不足', '担当者への確認', '引き継ぎ'], ['不足箇所を特定', '担当者に残っている資料を確認', '次回の確認事項として共有'],
      'どの設備のどの記録が不足しているか整理します。前回の担当者に、補足できる資料が残っているか確認します。分からない点は未確認と記し、班長と相談して次回の点検予定に反映します。',
      '確認できていない内容を推測で記録しない。', true),
  ],
  'sample-kappa': [
    question('点検の引き継ぎで、次の担当者に何を伝えますか？',
      '確認済みの項目と残っている作業を整理し、担当者に伝える。',
      ['作業範囲', '未確認事項', '記録の共有'], ['点検記録を読み合わせる', '残っている作業を整理', '担当者と認識を合わせる'],
      '点検記録をもとに、確認済みの範囲と未確認の項目を整理します。班の担当者に内容を見てもらい、次回の作業に関わる事項を記録と一緒に渡します。',
      '判断が必要な事項は保守班の責任者に確認する。', true),
  ],
};

function sampleQuestions(company) {
  const role = company.role || 'この職種';
  const common = [
    question('志望動機を教えてください。',
      role + 'の業務の中で特に関心のある点と、身につけたい力を話す。',
      ['業務への関心', '現場理解', '改善'],
      ['興味を持った業務を挙げる', '入社後にまず学ぶことを話す', '身につけたい力を伝える'],
      role + 'として、現場の困りごとを整理し、改善につなげる仕事に関心があります。入社後は担当業務の流れと、関係者がどこで判断に迷うかを学びたいです。改善できそうな点を見つけたら、小さな範囲で試し、結果を共有できるようになりたいです。',
      '求人票で確認した業務を一つ挙げる。', true),
    question('慣れていない業務をどう学びますか？',
      '資料を読んで小さく試し、疑問を具体的にして相談する。',
      ['手順', '試行', '認識合わせ'], ['手順と注意点を読む', '検証環境で試す', '疑問をまとめて相談する'],
      'まず手順を読み、作業の前提と完了の基準を確認します。試せる環境で小さな例を動かし、想定と違った点を記録します。疑問を担当者に確認し、次に同じ作業をするときの手順に反映します。',
      '本番のデータや設備で試す前に、作業可能な範囲を確認する。'),
  ];
  const questions = [...common, ...(roleQuestions[company.id] || [])];
  if (questions.length === 3) return questions;
  return [...questions, question('チームで進め方の意見が分かれたら、どうしますか？',
    '目的と制約を確認し、判断に必要な材料をそろえる。',
    ['共通の目的', '判断基準', '期限', '合意'], ['各案の背景を聞く', '制約と判断基準をそろえる', '試行や確認の期限を決める'],
    '各案が解決したい課題を聞き、チームで守りたい条件を確認します。期限と影響範囲を比べ、判断材料が足りない点を整理します。小さく試せる場合は結果を確認する日を決め、その時点で進め方を選びます。',
    '意見が分かれた相手の前提も確認する。')];
}

export function prepareWorkspace(input) {
  const work = normalize(input);
  work.seedVersion = Math.max(SEED_VERSION, Number(input.seedVersion) || 0);
  const legacy = input.demoWeights;
  work.settings.weights = Object.fromEntries(AXES.map(([key]) => {
    const value = legacy ? Number(legacy[key] ?? 1) * 20 : Number(work.settings.weights[key]);
    return [key, Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 20];
  }));
  work.companies = work.companies.map((company, index) => ({
    ...company, color: COLORS[index % COLORS.length], records: Array.isArray(company.records) ? company.records.filter(Boolean) : [],
  }));
  work.interviewDecks = work.interviewDecks.map(deck => ({
    ...deck, questions: Array.isArray(deck.questions) ? deck.questions.filter(q => typeof q?.q === 'string').map(q => ({
      ...q, keys: Array.isArray(q.keys) ? q.keys.filter(key => typeof key === 'string') : [],
    })) : [],
  }));
  work.answerNotes = input.answerNotes && typeof input.answerNotes === 'object' ? input.answerNotes : {};
  return work;
}

export function readDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && (!isDemo || saved.seedVersion >= SEED_VERSION)) return prepareWorkspace(saved);
  } catch {}
  if (!isDemo) return emptyWorkspace();
  const samples = makeSamples();
  return prepareWorkspace({
    ...samples,
    settings: {
      weights: STANDARD_WEIGHTS,
      currentSalary: 380,
      acceptSalary: 420,
      memo: '固定給と初年度の賞与を確認する。\n面接の前に質問を3つ選ぶ。\n帰宅時間と通勤経路を見直す。',
    },
    interviewDecks: samples.companies.map(company => ({
      id: company.id, companyId: company.id, questions: sampleQuestions(company),
    })),
  });
}

export function companyQuestions(company, decks) {
  const questions = decks.filter(deck => (deck.companyId || deck.id) === company.id).flatMap(deck => deck.questions);
  if (questions.length) {
    return questions.map((question, index) => ({
      id: question.id || 'deck-' + index, prompt: question.q, answer: question.ans || question.head || '',
    }));
  }
  if (!isDemo) return [];
  return sampleQuestions(company).map((question, index) => ({
    id: 'sample-' + index, prompt: question.q, answer: question.ans,
  }));
}
