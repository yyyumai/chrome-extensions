# Drive Video Speed v1.2.1

Google Drive動画の速度変更と、再生用動画ファイルの直接保存を行う個人用Chrome拡張です。Manifest V3。ビルドや外部ライブラリは不要です。

## 導入・更新

1. ZIPを解凍します。`drive-video-speed` フォルダを保管してください。
2. `chrome://extensions` を開き、「デベロッパー モード」をオンにします。
3. 初回は「パッケージ化されていない拡張機能を読み込む」から、manifest.jsonが入った `drive-video-speed` を選びます。
4. 既に導入済みなら、同じフォルダのファイルを更新した後、拡張カードの再読み込みボタンを押します。バージョンが **1.2.1** になったことを確認してください。
5. Google Driveの動画タブも再読み込みし、数秒再生します。

今回の更新では `downloads` 権限を追加しました。Chromeに確認が出た場合は内容を確認して有効化してください。保存先は選択画面で変更できます。初期ファイル名はChromeのダウンロードフォルダ内の `chatgpt/動画名.mp4` です。

## 速度変更

Drive画面の右上には、最初は小さな半透明の「速度」ボタンだけが出ます。クリックしてパネルを開き、 **1 / 1.25 / 1.5 / 2 / 2.5 / 3倍速**を選べます。

| 速度 | キー |
|---|---|
| 1× | Option/Alt + Shift + 0 |
| 1.25× | Option/Alt + Shift + 1 |
| 1.5× | Option/Alt + Shift + 2 |
| 2× | Option/Alt + Shift + 3 |
| 2.5× | Option/Alt + Shift + 4 |
| 3× | Option/Alt + Shift + 5 |

数字はキーボード上段を使用します。文字入力中・IME変換中は無視します。競合する場合はボタンを使用してください。「−」で小さなボタンに戻り、「×」で完全に非表示にできます。**Option/Alt + Shift + H** で非表示・再表示を切り替えられます。隠したままでも速度ショートカットは使えます。ページを再読み込みすると小さなボタンに戻ります。設定の永続保存はしません。

v1.0.0では動画本体が別originのiframe内にある構成に対応できませんでした。v1.1.0以降は `youtube.googleapis.com/embed/` のDrive用プレイヤーに対応し、親のDrive画面から速度を変更できます。

## 直接保存

1. 動画を `/file/d/.../view` の個別ページで開きます。Drive一覧のプレビューの場合は新しいウィンドウで開いてください。
2. 拡張の更新後にページを再読み込みし、数秒再生します。
3. 小さな「速度」ボタンでパネルを開き、**「動画を直接保存」** を押します。
4. 保存先を選びます。進捗・完了・失敗はパネルとChromeのダウンロード一覧で確認できます。

保存するのは、再生時にDriveが提供した音声・映像を含む単一ファイル形式（progressive）のMP4/WebMです。複数ある場合は高さの大きい形式を選びます。元のアップロードファイルと同じ解像度・画質とは限りません。ページの再生速度を3倍にしても、ダウンロードファイルそのものを3倍速に変換することはありません。

Drive画面の通常のダウンロード操作が使えない場合も、再生用の単一ファイルURLを取得できれば保存を試みます。**ダウンロード不可の全動画を必ず保存できる機能ではありません。** 音声・映像の分離配信だけの場合、DRM、URLの期限切れ、配信サーバー側の拒否、Google側の仕様変更には対応できない場合があります。映像・音声の結合や録画機能はありません。失敗時には理由や再試行方法を表示します。

## 仕組みと権限

- 実行サイトは `https://drive.google.com/*` と `https://youtube.googleapis.com/embed/*`。YouTube本体や全Webサイトへの実行権限はありません。
- 埋め込み側では、直接の親がDriveで、`ps=docs` がある場合だけ初期化します。Drive起点の関連about:/blob:等のフレームにも対応するため、Drive側に `match_origin_as_fallback` を設定しています。
- `content.js` は動画操作、UI、フレーム間連絡を担当します。originと送信元フレームを確認し、指定した速度や保存候補だけをやり取りします。
- `media-bridge.js` はページ側のMAIN環境で、**ページが既に要求した**Driveの再生情報API応答を読みます。fetch/XHRの結果から保存候補と動画タイトルだけをメモリ内に保持し、元のリクエストと応答は変更しません。必要に応じて当該プレイヤーのリソース読み込み情報も調べます。独自に認証情報やCookieを読み出しません。
- `background.js` は `downloads` 権限でユーザーが指定した保存を開始し、この拡張が開始したダウンロードの状態だけを確認します。保存URLはGoogleの動画配信ドメインのHTTPS `/videoplayback` に限定します。
- **解析・広告・外部サービスへのデータ送信はありません。** ダウンロード時にはGoogleの配信先から動画を取得する通信が発生します。v1.0/1.1の「拡張自身の通信なし」から、この部分が変わっています。
- 再生情報・URL・タイトルは設定ストレージへ保存せず、ページを閉じると破棄します。保存した動画とChrome自身のダウンロード履歴は残ります。
- `storage`、`cookies`、`history`、`tabs`、`webRequest`、`debugger`、追加の `host_permissions` は使用しません。downloads権限自体はダウンロードの管理能力を与えます。DOMへのアクセスも動画だけに技術的に分離されるわけではありません。
- MAIN環境の小さな補助コードはDriveのfetch/XHRをラップします。ページ側の変更や他拡張と競合する場合は、本拡張を無効にして再読み込みすれば元に戻ります。

## 制限・検証

速度変更は通常のvideo要素が対象です。Shadow DOM内の動画や上記以外のプレイヤーoriginは対象外です。video要素そのものの全画面表示やピクチャーインピクチャーではパネルを重ねられない場合があります。

ローカルChromeで速度操作・フレーム間操作・保存UIの50項目、模擬Chrome API等で保存処理・再生情報検出の15項目を確認しました。実際のGoogle Driveで今回の拡張を再読み込みした後の保存完了・音声付き動画の再生確認は未実施です。詳細は `TEST-RESULTS.md` を参照してください。

## ファイル

- `manifest.json`：権限と実行対象。
- `content.js`：速度操作、パネル、保存操作。
- `media-bridge.js`：既存の再生情報の取り出し。
- `background.js`：Chromeのダウンロード処理。
- `README.md`、`TEST-RESULTS.md`：説明と検証結果。

## 参照した仕様

- [Chrome公式：Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)
- [Chrome公式：Downloads API](https://developer.chrome.com/docs/extensions/reference/api/downloads)
- [Chrome公式：ローカル拡張の導入](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
- [yt-dlpのGoogle Drive抽出実装：現在の再生情報構造の確認](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/googledrive.py)

拡張本体は外部ライブラリやyt-dlpを同梱・実行しません。
