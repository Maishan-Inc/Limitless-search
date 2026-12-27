import type { Language } from "./locale";

const messages = {
  zh: {
    amount: "赞助金额", network: "付款网络", currency: "币种", recipient: "收款地址", pay: "使用钱包付款", review: "核对赞助信息", choose: "选择钱包", close: "关闭",
    invalid: "请输入正数，最多 {n} 位小数。", absent: "未检测到兼容钱包。可启用浏览器钱包插件，或复制地址手动转账。",
    fee: "请核对网络、金额和收款地址。网络费用另计，转账后无法撤销。", rent: "首次接收此代币可能需要支付 SOL 创建账户。",
    pending: "请在钱包中确认…", cancelled: "已取消钱包请求。", failed: "未取得交易凭证。请检查钱包记录、余额和网络后再试，避免重复转账。",
    sent: "交易已提交，等待链上确认。", view: "查看交易", again: "再次赞助", manual: "请长按或选中地址复制。",
  },
  "zh-TW": {
    amount: "贊助金額", network: "付款網路", currency: "幣種", recipient: "收款地址", pay: "使用錢包付款", review: "核對贊助資訊", choose: "選擇錢包", close: "關閉",
    invalid: "請輸入正數，最多 {n} 位小數。", absent: "未偵測到相容錢包。可啟用瀏覽器錢包擴充功能，或複製地址手動轉帳。",
    fee: "請核對網路、金額及收款地址。網路費用另計，轉帳後無法撤銷。", rent: "首次接收此代幣可能需要支付 SOL 建立帳戶。",
    pending: "請在錢包中確認…", cancelled: "已取消錢包請求。", failed: "未取得交易憑證。請檢查錢包紀錄、餘額及網路後再試，避免重複轉帳。",
    sent: "交易已提交，等待鏈上確認。", view: "查看交易", again: "再次贊助", manual: "請長按或選取地址複製。",
  },
  en: {
    amount: "Donation amount", network: "Network", currency: "Currency", recipient: "Recipient address", pay: "Pay with wallet", review: "Review donation", choose: "Choose a wallet", close: "Close",
    invalid: "Enter a positive amount with up to {n} decimal places.", absent: "No compatible wallet detected. Enable a browser wallet or copy the address for a manual transfer.",
    fee: "Check the network, amount and recipient. Network fees apply. Transfers are irreversible.", rent: "The first transfer may cost extra SOL to create the token account.",
    pending: "Confirm in your wallet…", cancelled: "Wallet request cancelled.", failed: "No transaction ID received. Check wallet history, balance and network before retrying to avoid duplicate transfers.",
    sent: "Submitted. Awaiting network confirmation.", view: "View transaction", again: "Donate again", manual: "Select or press and hold the address to copy it.",
  },
  ja: {
    amount: "支援金額", network: "ネットワーク", currency: "通貨", recipient: "送金先アドレス", pay: "ウォレットで支払う", review: "支援内容を確認", choose: "ウォレットを選択", close: "閉じる",
    invalid: "正の数を小数点以下 {n} 桁までで入力してください。", absent: "対応ウォレットがありません。拡張機能を有効にするか、アドレスをコピーして送金してください。",
    fee: "ネットワーク、金額、送金先をご確認ください。別途手数料がかかります。送金は取り消せません。", rent: "初回はトークン口座の作成に SOL が必要な場合があります。",
    pending: "ウォレットで確認してください…", cancelled: "リクエストをキャンセルしました。", failed: "取引 ID がありません。重複送金を防ぐため、履歴、残高、ネットワークを確認してください。",
    sent: "送信済み。承認を待っています。", view: "取引を表示", again: "もう一度支援", manual: "アドレスを長押しまたは選択してコピーしてください。",
  },
  fr: {
    amount: "Montant du don", network: "Réseau", currency: "Devise", recipient: "Adresse du destinataire", pay: "Payer avec un portefeuille", review: "Vérifier le don", choose: "Choisir un portefeuille", close: "Fermer",
    invalid: "Saisissez un montant positif avec {n} décimales au maximum.", absent: "Aucun portefeuille compatible détecté. Activez une extension ou copiez l’adresse pour un transfert manuel.",
    fee: "Vérifiez le réseau, le montant et l’adresse. Des frais de réseau s’appliquent. Le transfert est irréversible.", rent: "Le premier transfert peut nécessiter des SOL pour créer le compte de jetons.",
    pending: "Confirmez dans le portefeuille…", cancelled: "Demande annulée.", failed: "Aucun identifiant reçu. Vérifiez l’historique, le solde et le réseau avant de réessayer afin d’éviter un double paiement.",
    sent: "Transaction envoyée, en attente de confirmation.", view: "Voir la transaction", again: "Faire un autre don", manual: "Sélectionnez l’adresse ou appuyez longuement pour la copier.",
  },
  ru: {
    amount: "Сумма пожертвования", network: "Сеть", currency: "Валюта", recipient: "Адрес получателя", pay: "Оплатить через кошелёк", review: "Проверьте перевод", choose: "Выберите кошелёк", close: "Закрыть",
    invalid: "Введите положительную сумму, не более {n} знаков после запятой.", absent: "Совместимый кошелёк не найден. Включите расширение или скопируйте адрес для перевода вручную.",
    fee: "Проверьте сеть, сумму и адрес. Комиссия сети оплачивается отдельно. Отменить перевод нельзя.", rent: "При первом переводе для создания счёта токена могут потребоваться SOL.",
    pending: "Подтвердите в кошельке…", cancelled: "Запрос отменён.", failed: "Нет идентификатора операции. Проверьте историю, баланс и сеть, чтобы не отправить перевод повторно.",
    sent: "Отправлено. Ожидается подтверждение сети.", view: "Посмотреть перевод", again: "Помочь ещё раз", manual: "Выделите или удерживайте адрес для копирования.",
  },
};
export const donationCopy: Record<Language, typeof messages.en> = messages;
