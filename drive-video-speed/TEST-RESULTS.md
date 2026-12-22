# v1.2.1 UI変更

初期表示を小さなボタンに変更。「−」で縮小、「×」で完全非表示、Option/Alt + Shift + Hで復帰。構文チェック済み。以下65項目はv1.2.0時点の検証記録で、v1.2.1の全項目再実行結果ではありません。

# v1.2.0 検証結果

2026-10-06（日本時間）。合計65項目合格。

速度変更28項目：配布content.jsをローカルHTMLのvideo要素に読み込んでChromeで検証。
フレーム間14項目：テスト用コピーのorigin定数のみローカルの別ポートに変更し、Chromeの実iframe・postMessageで検証。
保存UI8項目：テスト用コピーに関数の呼び出し口を追加し、Chromeの実DOMと模擬downloads APIで検証。信頼されたユーザークリックは自動化していません。
保存・再生情報15項目：Node VMで模擬Chrome API・fetch/XHRを使って検証。

実Google Driveのiframe originは実画面で確認しました。実サイトで修正版を読み込み、動画を最後までダウンロードして音声・映像を再生する確認は未実施です。テストには実動画のデータ取得・認証・URL期限・サーバー側制限・OS保存ダイアログ・全画面は含まれません。

```text
PASS controls visible
PASS button 1x
PASS button 1.25x
PASS button 1.5x
PASS button 2x
PASS button 2.5x
PASS button 3x
PASS selected state
PASS shortcut 1x
PASS shortcut 1.25x
PASS shortcut 1.5x
PASS shortcut 2x
PASS shortcut 2.5x
PASS shortcut 3x
PASS typing ignored
PASS IME ignored
PASS unmodified key ignored
PASS native rate reflected
PASS non-preset clears selection
PASS collapse
PASS expand
PASS hidden video removes UI
PASS SPA replacement found
PASS replacement controlled
PASS metadata restores explicit choice
PASS old video untouched
PASS no-video removes UI
PASS no-video does not consume shortcut
```

```text
PASS Drive parent UI appears over cross-origin player
PASS iframe actual rate 1x
PASS iframe actual rate 1.25x
PASS iframe actual rate 1.5x
PASS iframe actual rate 2x
PASS iframe actual rate 2.5x
PASS iframe actual rate 3x
PASS parent keyboard controls child video
PASS wrong origin rejected
PASS wrong source rejected
PASS out-of-range command rejected
PASS removed iframe clears UI
PASS non-Drive player does not initialize
PASS replacement iframe reconnects
```

```text
PASS matching media is downloaded
PASS highest progressive quality chosen
PASS media title retained
PASS completion is reported
PASS stale media from different video rejected
PASS unsupported media message visible
PASS retry remains possible
PASS unrelated download target rejected
```

```text
PASS valid media starts download
PASS save dialog and no overwrite
PASS filename path traversal sanitized
PASS http URL rejected
PASS lookalike domain rejected
PASS wrong endpoint rejected
PASS embedded credentials rejected
PASS unrelated sender rejected
PASS own download status returned
PASS other extension history not returned
PASS original fetch response preserved
PASS progressive format and title extracted
PASS unrelated response ignored
PASS metadata replay works
PASS XHR response supported
```
