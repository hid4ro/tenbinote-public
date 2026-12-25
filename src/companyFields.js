// Shared by the screen and the server route that organizes postings.
export const companyFields={roleLabel:'カード用職種名（28文字以内）',trackLabel:'カード用キャリアタグ（22文字以内）',salaryLabel:'カード用年収タグ（20文字以内）',mediaLabel:'カード用応募経路名（26文字以内）',name:'会社名',role:'職種（30文字以内。業務説明はworkへ）',media:'転職サイト・エージェント名のみ（30文字以内。不明なら未確認）',salary:'年収レンジのみ（20文字以内。例：400〜510万円。補足はmonthlyへ）',monthly:'月給',overtime:'残業',hours:'勤務時間',holiday:'休日',bonus:'賞与',housing:'手当・福利厚生',work:'具体的な業務',training:'研修・育成',issue:'懸念点',risk:'リスクの補足',verify:'確認したいこと',source:'出典URL・確認日',evidence:'求人票とネット情報の区別・根拠',judgement:'評価・判断',track:'キャリアタグ（24文字以内。例：組み込み・通信・クラウド。補足はthreeへ）',three:'経験につながること'};

export const companyFieldLabels = {
  ...companyFields,
  roleLabel: 'カード用職種名', trackLabel: 'カード用キャリアタグ',
  salaryLabel: 'カード用年収タグ', mediaLabel: 'カード用応募経路名',
  role: '職種', track: 'キャリアタグ', media: '応募経路', salary: '年収',
  source: '出典', evidence: '根拠',
};
