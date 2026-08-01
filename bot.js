const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');

const token = '8963205920:AAE-ITYTNCRJXQvIT9rf6KnMFrSVwNrpZWw';
const FFS_KEY = 'ffs-7f8e-8c4d-18f2-4c26825a923f';
const FFS_DOMAIN = 'https://freefireservices.com/api/v1';
const CHANNEL_ID = '-5592489195';
const OTHER_BOT_ID = 8963205920;

const REGIONS = ["BR", "US", "SAC", "NA", "IND", "BD", "ID", "ME", "VN", "TH", "CIS", "PK", "SG", "EU", "TW"];
const SEARCH_EXPIRY_MS = 24 * 60 * 60 * 1000;
const JSON_FILE = path.join(__dirname, 'request.json');
const SOURCE_ZIP = path.join(__dirname, 'ffs.zip');

const EMOJIS = {
  encantado: '<tg-emoji emoji-id="5395357957552609518">🤩</tg-emoji>',
  viajando: '<tg-emoji emoji-id="5231361378748472914">😵</tg-emoji>',
  dado: '<tg-emoji emoji-id="5190428893013615098">🎲</tg-emoji>',
  game: '<tg-emoji emoji-id="5411362113799071386">🎮</tg-emoji>',
  suspiro: '<tg-emoji emoji-id="5201990176175299013">😮‍💨</tg-emoji>',
  oculos: '<tg-emoji emoji-id="5472178859300363509">😎</tg-emoji>',
  duvida: '<tg-emoji emoji-id="5415710007977057510">🤨</tg-emoji>',
  espirro: '<tg-emoji emoji-id="5416034540000910728">🤧</tg-emoji>',
  check: '<tg-emoji emoji-id="5233638613358486264">✅</tg-emoji>',
  cross: '<tg-emoji emoji-id="5445350865776941647">❌</tg-emoji>',
  tedio: '<tg-emoji emoji-id="5368740812563683377">🙄</tg-emoji>',
  info_social: '<tg-emoji emoji-id="5386399931378440814">😎</tg-emoji>',
  info_dates: '<tg-emoji emoji-id="5233638613358486264">🚗</tg-emoji>',
  info_pet: '<tg-emoji emoji-id="5402406965252989103">🔥</tg-emoji>',
  info_guild: '<tg-emoji emoji-id="5201990176175299013">📞</tg-emoji>',
  info_captain: '<tg-emoji emoji-id="5415729507128580146">🤓</tg-emoji>',
  info_profile: '<tg-emoji emoji-id="5472411062412254753">🧑‍🎓</tg-emoji>',
  info_rank: '<tg-emoji emoji-id="5368414803071081408">🤔</tg-emoji>',
  globo: '<tg-emoji emoji-id="5233638613358486264">🚗</tg-emoji>',
  castelo: '<tg-emoji emoji-id="5373005951311812951">🏰</tg-emoji>',
  grafico: '<tg-emoji emoji-id="5399988606607564193">📊</tg-emoji>',
  sorriso: '<tg-emoji emoji-id="5395584242199566822">😏</tg-emoji>',
  espada: '<tg-emoji emoji-id="5373098778439982772">⚔️</tg-emoji>',
  nerd: '<tg-emoji emoji-id="5415729507128580146">🤓</tg-emoji>',
  surpreso: '<tg-emoji emoji-id="5399965637122463308">😮</tg-emoji>'
};

const bot = new TelegramBot(token, {
  polling: {
    autoStart: true,
    params: { timeout: 10 }
  }
});

const log = (level, message) => {
  const colors = {
    STARTING: chalk.green,
    INFO: chalk.cyan,
    ERROR: chalk.red,
    WARNING: chalk.yellow,
    SUCCESS: chalk.magenta,
  };
  const color = colors[level] || chalk.white;
  console.log(`${color(`[${level}]`)} ${message}`);
};

const getLinkKeyboard = () => ({
  inline_keyboard: [
    [{ text: 'Free Fire Services', url: 'https://t.me/garenaservices', icon_custom_emoji_id: '5415729507128580146' }]
  ]
});

const getConfirmKeyboard = (uid) => ({
  inline_keyboard: [
    [
      { text: 'Sim', callback_data: `like_yes_${uid}`, icon_custom_emoji_id: '5413482938585063042' },
      { text: 'Não', callback_data: `like_no_${uid}`, icon_custom_emoji_id: '5409023834818878389' }
    ]
  ]
});

const safeDelete = async (chatId, messageId, delay = 0) => {
  if (delay > 0) {
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  try {
    await bot.deleteMessage(chatId, messageId);
  } catch (e) {}
};

const scheduleDeletion = async (chatId, userMsgId, botMsgId, delay = 10000) => {
  setTimeout(async () => {
    if (userMsgId) await safeDelete(chatId, userMsgId);
    if (botMsgId) await safeDelete(chatId, botMsgId);
  }, delay);
};

const isUserInChannel = async (userId) => {
  try {
    const member = await bot.getChatMember(CHANNEL_ID, userId);
    return ['member', 'administrator', 'creator'].includes(member.status);
  } catch (error) {
    log('ERROR', `Erro ao verificar membro do canal: ${error.message}`);
    return false;
  }
};

const userCooldowns = {};
const userCommandTimestamps = {};

const checkRateLimit = (userId) => {
  const now = Date.now();
  const cooldown = userCooldowns[userId];
  if (cooldown && cooldown > now) {
    return { allowed: false, remaining: Math.ceil((cooldown - now) / 1000) };
  }

  if (!userCommandTimestamps[userId]) userCommandTimestamps[userId] = [];
  const timestamps = userCommandTimestamps[userId];
  while (timestamps.length && now - timestamps[0] > 5000) timestamps.shift();

  if (timestamps.length >= 3) {
    userCooldowns[userId] = now + 10000;
    userCommandTimestamps[userId] = [];
    return { allowed: false, remaining: 10 };
  }

  timestamps.push(now);
  return { allowed: true };
};

const pendingConfirmations = {};

let lastPollingErrorTime = 0;
let pollingErrorCount = 0;

bot.on('polling_error', (err) => {
  const now = Date.now();
  if (err.message && (err.message.includes('502') || err.message.includes('429'))) {
    if (now - lastPollingErrorTime > 60000) {
      pollingErrorCount = 0;
      lastPollingErrorTime = now;
    }
    pollingErrorCount++;
    if (pollingErrorCount % 10 === 0) {
      log('WARNING', `Polling error (${err.message}) - suppressed after ${pollingErrorCount} occurrences`);
    }
    return;
  }
  log('ERROR', `Polling error: ${err.message}`);
});

bot.on('message', (msg) => {
  if (msg.from && msg.from.id === OTHER_BOT_ID && msg.chat && msg.chat.id) {
    setTimeout(async () => {
      await safeDelete(msg.chat.id, msg.message_id);
    }, 10000);
  }
});

const checkBotPermissions = async (chatId) => {
  if (chatId > 0) {
    return {
      isAdmin: true,
      canDeleteMessages: true,
      canPinMessages: true,
      canBanUsers: true,
      canManageTopics: true
    };
  }

  try {
    const botInfo = await bot.getMe();
    const botMember = await bot.getChatMember(chatId, botInfo.id);

    if (botMember.status !== 'administrator' && botMember.status !== 'creator') {
      return {
        isAdmin: false,
        canDeleteMessages: false,
        canPinMessages: false,
        canBanUsers: false,
        canManageTopics: false
      };
    }

    return {
      isAdmin: true,
      canDeleteMessages: botMember.can_delete_messages || false,
      canPinMessages: botMember.can_pin_messages || false,
      canBanUsers: botMember.can_restrict_members || false,
      canManageTopics: botMember.can_manage_topics || false
    };
  } catch (error) {
    log('ERROR', `Erro ao verificar permissões: ${error.message}`);
    return {
      isAdmin: false,
      canDeleteMessages: false,
      canPinMessages: false,
      canBanUsers: false,
      canManageTopics: false
    };
  }
};

const checkRequiredPermissions = async (chatId) => {
  if (chatId > 0) return { ok: true, missing: [] };

  const perms = await checkBotPermissions(chatId);
  const missing = [];

  if (!perms.isAdmin) missing.push('Ser administrador do grupo');
  if (!perms.canDeleteMessages) missing.push('Apagar mensagens');
  if (!perms.canPinMessages) missing.push('Fixar mensagens');
  if (!perms.canBanUsers) missing.push('Banir usuários');

  return { ok: missing.length === 0, missing };
};

const sendPermissionError = async (chatId, userMsgId, threadId, missing) => {
  const permText = `
${EMOJIS.espirro} <b>Permissões insuficientes!</b>

${missing.map(p => `⊹ ${p}`).join('\n')}

${EMOJIS.tedio} Peça a um administrador que conceda as seguintes permissões acima.
  `.trim();
  const options = {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard()
  };
  if (threadId) options.message_thread_id = threadId;
  const permMsg = await bot.sendMessage(chatId, permText, options);
  scheduleDeletion(chatId, userMsgId, permMsg.message_id);
};

const formatDate = (ts) => {
  if (!ts) return 'N/A';
  const d = new Date(ts * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`;
};

const formatPlayerInfo = (data) => {
  const basic = data.basicInfo || {};
  const social = data.socialInfo || {};
  const profile = data.profileInfo || {};
  const clan = data.clanBasicInfo || {};
  const captain = data.captainBasicInfo || {};
  const pet = data.petInfo || {};
  const credit = data.creditScoreInfo || {};
  const diamond = data.diamondCostRes || {};

  let lines = [];

  lines.push(`${EMOJIS.info_social} <b>Informações Sociais</b>`);
  if (basic.nickname) lines.push(`⊹ <b>Nickname</b>: <code>${basic.nickname}</code>`);
  if (basic.accountId) lines.push(`⊹ <b>ID</b>: <code>${basic.accountId}</code>`);
  if (basic.region) lines.push(`⊹ <b>Região</b>: <code>${basic.region}</code>`);
  if (basic.level) lines.push(`⊹ <b>Level</b>: <code>${basic.level}</code>`);
  if (basic.exp) lines.push(`⊹ <b>Experiência</b>: <code>${Number(basic.exp).toLocaleString('pt-BR')}</code>`);
  if (basic.liked !== undefined) lines.push(`⊹ <b>Total de Likes</b>: <code>${Number(basic.liked).toLocaleString('pt-BR')}</code>`);
  if (basic.releaseVersion) lines.push(`⊹ <b>Versão</b>: <code>${basic.releaseVersion}</code>`);
  if (basic.seasonId) lines.push(`⊹ <b>Temporada atual</b>: <code>${basic.seasonId}</code>`);
  if (basic.badgeCnt !== undefined) lines.push(`⊹ <b>Total de emblemas</b>: <code>${basic.badgeCnt}</code>`);
  if (basic.badgeId) lines.push(`⊹ <b>Emblema ativo</b>: <code>${basic.badgeId}</code>`);
  if (social.signature) lines.push(`⊹ <b>Biografia</b>: <code>${social.signature}</code>`);
  if (social.language) lines.push(`⊹ <b>Idioma</b>: <code>${social.language}</code>`);
  if (social.gender) lines.push(`⊹ <b>Gênero</b>: <code>${social.gender}</code>`);
  if (social.timeActive) lines.push(`⊹ <b>Horário ativo</b>: <code>${social.timeActive}</code>`);
  lines.push('');

  lines.push(`${EMOJIS.info_dates} <b>Datas e Horários</b>`);
  if (basic.lastLoginAt) {
    lines.push(`⊹ <b>Último login</b>: <code>${formatDate(basic.lastLoginAt)}</code>`);
  }
  if (basic.createAt) {
    lines.push(`⊹ <b>Criação da conta</b>: <code>${formatDate(basic.createAt)}</code>`);
  }
  lines.push('');

  if (basic.rank !== undefined || basic.csRank !== undefined) {
    lines.push(`${EMOJIS.info_rank} <b>Ranking</b>`);
    if (basic.rank) lines.push(`⊹ <b>Rank BR</b>: <code>${basic.rank}</code>`);
    if (basic.rankingPoints) lines.push(`⊹ <b>Pontos BR</b>: <code>${basic.rankingPoints}</code>`);
    if (basic.csRank) lines.push(`⊹ <b>Rank CS</b>: <code>${basic.csRank}</code>`);
    if (basic.csRankingPoints) lines.push(`⊹ <b>Pontos CS</b>: <code>${basic.csRankingPoints}</code>`);
    if (basic.maxRank) lines.push(`⊹ <b>Máximo Rank BR</b>: <code>${basic.maxRank}</code>`);
    if (basic.csMaxRank) lines.push(`⊹ <b>Máximo Rank CS</b>: <code>${basic.csMaxRank}</code>`);
    lines.push('');
  }

  if (profile.clothes || profile.equipedSkills || profile.avatarId) {
    lines.push(`${EMOJIS.info_profile} <b>Perfil / Roupas / Habilidades</b>`);
    if (profile.avatarId) lines.push(`⊹ <b>Avatar ID</b>: <code>${profile.avatarId}</code>`);
    if (profile.skinColor) lines.push(`⊹ <b>Cor da pele</b>: <code>${profile.skinColor}</code>`);
    if (profile.clothes && profile.clothes.length) {
      lines.push(`⊹ <b>Roupas</b>: <code>${profile.clothes.join(', ')}</code>`);
    }
    if (profile.equipedSkills && profile.equipedSkills.length) {
      lines.push(`⊹ <b>Habilidades equipadas</b>: <code>${profile.equipedSkills.join(', ')}</code>`);
    }
    lines.push('');
  }

  if (pet.id) {
    lines.push(`${EMOJIS.info_pet} <b>Pet</b>`);
    lines.push(`⊹ <b>ID</b>: <code>${pet.id}</code>`);
    if (pet.level) lines.push(`⊹ <b>Nível</b>: <code>${pet.level}</code>`);
    if (pet.exp) lines.push(`⊹ <b>Experiência</b>: <code>${pet.exp}</code>`);
    if (pet.skinId) lines.push(`⊹ <b>Skin ID</b>: <code>${pet.skinId}</code>`);
    if (pet.selectedSkillId) lines.push(`⊹ <b>Habilidade ativa</b>: <code>${pet.selectedSkillId}</code>`);
    lines.push('');
  }

  if (clan.clanId) {
    lines.push(`${EMOJIS.info_guild} <b>Guilda</b>`);
    lines.push(`⊹ <b>ID</b>: <code>${clan.clanId}</code>`);
    if (clan.clanName) lines.push(`⊹ <b>Nome</b>: <code>${clan.clanName}</code>`);
    if (clan.clanLevel) lines.push(`⊹ <b>Nível</b>: <code>${clan.clanLevel}</code>`);
    if (clan.capacity) lines.push(`⊹ <b>Capacidade</b>: <code>${clan.capacity}</code>`);
    if (clan.memberNum) lines.push(`⊹ <b>Membros</b>: <code>${clan.memberNum}</code>`);
    lines.push('');
  }

  if (captain.accountId) {
    lines.push(`${EMOJIS.info_captain} <b>Líder da Guilda</b>`);
    if (captain.nickname) lines.push(`⊹ <b>Nickname</b>: <code>${captain.nickname}</code>`);
    if (captain.accountId) lines.push(`⊹ <b>ID</b>: <code>${captain.accountId}</code>`);
    if (captain.level) lines.push(`⊹ <b>Level</b>: <code>${captain.level}</code>`);
    if (captain.region) lines.push(`⊹ <b>Região</b>: <code>${captain.region}</code>`);
    if (captain.liked !== undefined) lines.push(`⊹ <b>Likes</b>: <code>${Number(captain.liked).toLocaleString('pt-BR')}</code>`);
    lines.push('');
  }

  const hasExtras = (credit.creditScore !== undefined) || (credit.rewardState) || (diamond.diamondCost !== undefined);
  if (hasExtras) {
    lines.push(`${EMOJIS.game} <b>Informações Extras</b>`);
    if (credit.creditScore !== undefined) lines.push(`⊹ <b>Pontuação de credibilidade</b>: <code>${credit.creditScore}</code>`);
    if (credit.rewardState) lines.push(`⊹ <b>Estado de recompensa</b>: <code>${credit.rewardState}</code>`);
    if (diamond.diamondCost !== undefined) lines.push(`⊹ <b>Custo em diamantes</b>: <code>${diamond.diamondCost}</code>`);
    lines.push('');
  }

  return lines.join('\n').trim();
};

const formatGuildInfo = (data) => {
  const guild = data.data || {};
  let lines = [];

  lines.push(`${EMOJIS.castelo} <b>INFORMAÇÕES DA GUILDA!</b>`);
  if (guild.guildName) lines.push(`⊹ <b>Nome</b>: <code>${guild.guildName}</code>`);
  if (guild.guildId) lines.push(`⊹ <b>UID</b>: <code>${guild.guildId}</code>`);
  if (guild.region) lines.push(`⊹ <b>Região</b>: <code>${guild.region}</code>`);
  if (guild.welcomeMessage) lines.push(`⊹ <b>Boas vindas</b>: <code>${guild.welcomeMessage}</code>`);
  if (guild.totalMembers !== undefined && guild.maxMembers !== undefined) {
    lines.push(`⊹ <b>Total de membros</b>: <code>${guild.totalMembers} / ${guild.maxMembers}</code>`);
  }
  if (guild.created_at) {
    const parts = guild.created_at.split(' ');
    const dateParts = parts[0].split('-');
    const timeParts = parts[1].split(':');
    const formatted = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]} - ${timeParts[0]}:${timeParts[1]}:${timeParts[2]}`;
    lines.push(`⊹ <b>Criada</b>: <code>${formatted}</code>`);
  }

  lines.push('');

  let stats = [];
  if (guild.balance !== undefined) stats.push(`<b>Saldo</b>: <code>${Number(guild.balance).toLocaleString('pt-BR')}</code>`);
  if (guild.score !== undefined) stats.push(`<b>Score</b>: <code>${guild.score}</code>`);
  if (guild.xp !== undefined) stats.push(`<b>XP</b>: <code>${Number(guild.xp).toLocaleString('pt-BR')}</code>`);
  if (guild.playTime !== undefined) stats.push(`<b>Tempo de jogo</b>: <code>${Number(guild.playTime).toLocaleString('pt-BR')}</code>`);
  if (guild.upgrades !== undefined) stats.push(`<b>Upgrades</b>: <code>${guild.upgrades}</code>`);
  if (guild.achievements !== undefined) stats.push(`<b>Conquistas</b>: <code>${guild.achievements}</code>`);

  if (stats.length > 0) {
    lines.push(`${EMOJIS.grafico} <b>ESTÉTICAS DA GUILDA!</b>`);
    for (let i = 0; i < stats.length; i += 2) {
      const pair = stats.slice(i, i + 2).join(' | ');
      lines.push(`⊹ ${pair}`);
    }
  }

  return lines.join('\n').trim();
};

const readJSON = () => {
  try {
    if (!fs.existsSync(JSON_FILE)) {
      fs.writeFileSync(JSON_FILE, '{}', 'utf8');
    }
    const data = fs.readFileSync(JSON_FILE, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    return {};
  }
};

const writeJSON = (data) => {
  try {
    fs.writeFileSync(JSON_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    log('ERROR', `Erro ao escrever JSON: ${e.message}`);
  }
};

const cleanExpiredSearches = (db) => {
  const now = Date.now();
  let changed = false;
  for (const chatId in db) {
    if (db[chatId].timestamp && now - db[chatId].timestamp > SEARCH_EXPIRY_MS) {
      delete db[chatId];
      changed = true;
    }
  }
  if (changed) writeJSON(db);
  return db;
};

const getSearchData = (chatId) => {
  let db = readJSON();
  db = cleanExpiredSearches(db);
  return db[chatId] || null;
};

const saveSearchData = (chatId, data) => {
  let db = readJSON();
  db[chatId] = data;
  writeJSON(db);
};

const formatSearchResult = (guild, index, total, region) => {
  const lines = [];
  lines.push(`${EMOJIS.castelo} <b>RESULTADO BUSCA DE GUILDAS!</b>`);
  lines.push(`⊹ <b>Resultados</b>: <code>${total}</code>`);
  lines.push(`⊹ <b>Região</b>: <code>${region}</code>`);
  lines.push('');

  lines.push(`${EMOJIS.espada} <b>RESULTADO SLOT #${index + 1}</b>`);
  if (guild.guildName) lines.push(`⊹ <b>Nome</b>: <code>${guild.guildName}</code>`);
  if (guild.guildId) lines.push(`⊹ <b>UID</b>: <code>${guild.guildId}</code>`);
  if (guild.guildSlogan) lines.push(`⊹ <b>Slogan</b>: <code>${guild.guildSlogan}</code>`);
  if (guild.leaderUid) lines.push(`⊹ <b>Dono</b>: <code>${guild.leaderUid}</code>`);
  if (guild.guildLevel !== undefined) lines.push(`⊹ <b>Nível da guilda</b>: <code>${guild.guildLevel}</code>`);
  if (guild.totalMembers !== undefined && guild.maxMembers !== undefined) {
    lines.push(`⊹ <b>Membros</b>: <code>${guild.totalMembers} / ${guild.maxMembers}</code>`);
  } else if (guild.totalMembers !== undefined) {
    lines.push(`⊹ <b>Membros</b>: <code>${guild.totalMembers}</code>`);
  }
  if (guild.totalActivityPoints !== undefined) {
    lines.push(`⊹ <b>Pontos totais</b>: <code>${Number(guild.totalActivityPoints).toLocaleString('pt-BR')}</code>`);
  }
  if (guild.weeklyActivityPoints !== undefined) {
    lines.push(`⊹ <b>Pontos semana</b>: <code>${Number(guild.weeklyActivityPoints).toLocaleString('pt-BR')}</code>`);
  }
  if (guild.creationTime) {
    lines.push(`⊹ <b>Criada</b>: <code>${formatDate(guild.creationTime)}</code>`);
  }
  if (guild.minLevelRequired !== undefined) {
    lines.push(`⊹ <b>Nível mínimo</b>: <code>${guild.minLevelRequired}</code>`);
  }
  if (guild.minBrRankRequired !== undefined) {
    lines.push(`⊹ <b>Rank BR mínimo</b>: <code>${guild.minBrRankRequired}</code>`);
  }
  if (guild.minCsRankRequired !== undefined) {
    lines.push(`⊹ <b>Rank CS mínimo</b>: <code>${guild.minCsRankRequired}</code>`);
  }

  lines.push('');
  lines.push(`${EMOJIS.sorriso} Navegue entre os slots com os botões abaixo.`);

  return lines.join('\n');
};

const getSearchKeyboard = (chatId, currentPage, total) => {
  const buttons = [];
  const row = [];

  if (currentPage > 0) {
    row.push({
      text: 'Anterior',
      callback_data: `gsearch_prev_${chatId}`,
      icon_custom_emoji_id: '6039539366177541657'
    });
  } else {
    row.push({
      text: 'Anterior',
      callback_data: 'gsearch_noop',
      icon_custom_emoji_id: '6039539366177541657'
    });
  }

  row.push({
    text: `${currentPage + 1}/${total}`,
    callback_data: 'gsearch_info',
    icon_custom_emoji_id: '6037475557082403885'
  });

  if (currentPage < total - 1) {
    row.push({
      text: 'Próximo',
      callback_data: `gsearch_next_${chatId}`,
      icon_custom_emoji_id: '6037622221625626773'
    });
  } else {
    row.push({
      text: 'Próximo',
      callback_data: 'gsearch_noop',
      icon_custom_emoji_id: '6037622221625626773'
    });
  }

  buttons.push(row);

  buttons.push([
    { text: 'Free Fire Services', url: 'https://t.me/garenaservices', icon_custom_emoji_id: '5415729507128580146' }
  ]);

  return { inline_keyboard: buttons };
};

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;
  const user = msg.from;
  const userDisplay = user.username ? `@${user.username}` : user.first_name || 'usuário';

  const isMember = await isUserInChannel(userId);

  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  const startText = `
${EMOJIS.game} <b>LIKE BR - FREE FIRE LIKE</b>

Seja bem-vindo(a), <u><b>${userDisplay}</b></u>!

Recursos disponíveis:
• <b>/like REGIAO ID</b> - Envia likes (ex: <code>/like br 123456</code>)
• <b>/info REGIAO ID</b> - Consulta informações (ex: <code>/info br 123456</code>)
• <b>/guilda REGIAO ID</b> - Consulta informações da guilda (ex: <code>/guilda br 123456</code>)
• <b>/guildsearch REGIAO NOME</b> - Busca guildas por nome (ex: <code>/guildsearch br root</code>)
• <b>/source</b> - Baixar código fonte do bot
• <b>/regions</b> - Lista todas as regiões suportadas
  `.trim();

  const options = {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard()
  };
  if (threadId) options.message_thread_id = threadId;

  await bot.sendMessage(chatId, startText, options);
});

bot.onText(/\/regions/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  const regionsText = `
${EMOJIS.globo} <b>Novos multi-região disponíveis!</b>
⊹ BR, US, SAC, NA, IND, BD, ID, ME
⊹ TH, CIS, PK, SG, EU, TW, VN

Temos suporte para todas as regiões acima!
  `.trim();

  const options = {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard()
  };
  if (threadId) options.message_thread_id = threadId;

  await bot.sendMessage(chatId, regionsText, options);
});

bot.onText(/\/like(?:\s+(\w+)\s+(\d+))?/, async (msg, match) => {
  const now = Date.now() / 1000;
  if (now - msg.date > 60) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;
  const region = match ? match[1] : null;
  const uid = match ? match[2] : null;

  if (chatId < 0) {
    const permCheck = await checkRequiredPermissions(chatId);
    if (!permCheck.ok) {
      await sendPermissionError(chatId, userMsgId, threadId, permCheck.missing);
      return;
    }
  }

  const rateCheck = checkRateLimit(userId);
  if (!rateCheck.allowed) {
    const rateText = `
${EMOJIS.duvida} <b><u>Coração acelerado!</u></b>
Aguarde <b>${rateCheck.remaining} segundos</b> para usar novamente.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const rateMsg = await bot.sendMessage(chatId, rateText, options);
    scheduleDeletion(chatId, userMsgId, rateMsg.message_id);
    return;
  }

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  if (!region || !uid) {
    const errorText = `
${EMOJIS.viajando} <b>Uso incorreto!</b>
⊹ Use: <code>/like REGIAO ID</code> (ex: <code>/like br 123456</code>)
⊹ Regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const regionUpper = region.toUpperCase();
  if (!REGIONS.includes(regionUpper)) {
    const errorText = `
${EMOJIS.viajando} <b>Região inválida!</b>
⊹ Use uma das regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const existing = Object.entries(pendingConfirmations).find(([key, val]) => val.userId === userId && val.chatId === chatId);
  if (existing) {
    const errorText = `
${EMOJIS.viajando} <b><u>Confirmação pendente!</u></b>
Aguarde ou cancele a anterior.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const confirmText = `
${EMOJIS.oculos} <b><u>Confirme os dados</u></b>
⊹ <b>Região</b>: <code>${regionUpper}</code>
⊹ <b>ID</b>: <code>${uid}</code>
Você tem <b>10 segundos</b> para confirmar.
  `.trim();

  const options = {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getConfirmKeyboard(uid)
  };
  if (threadId) options.message_thread_id = threadId;

  const confirmMsg = await bot.sendMessage(chatId, confirmText, options);

  const confirmKey = `${chatId}_${confirmMsg.message_id}`;
  const expireTime = Date.now() + 10000;

  pendingConfirmations[confirmKey] = {
    userId,
    chatId,
    messageId: confirmMsg.message_id,
    userMsgId,
    uid,
    region: regionUpper,
    threadId,
    expireTime,
    timeout: setTimeout(async () => {
      try {
        await safeDelete(chatId, confirmMsg.message_id);
        if (userMsgId) await safeDelete(chatId, userMsgId);
      } catch (e) {}
      delete pendingConfirmations[confirmKey];
    }, 10000)
  };
});

bot.on('callback_query', async (callbackQuery) => {
  const data = callbackQuery.data;
  const message = callbackQuery.message;
  const chatId = message.chat.id;
  const userId = callbackQuery.from.id;
  const messageId = message.message_id;
  const threadId = message.message_thread_id;

  if (data.startsWith('gsearch_')) {
    const parts = data.split('_');
    const action = parts[1];
    const chatIdStr = parts[2];

    if (chatIdStr && parseInt(chatIdStr) !== chatId) {
      await bot.answerCallbackQuery(callbackQuery.id, { text: '🚫 Esta mensagem pertence a outra conversa.', show_alert: true });
      return;
    }

    if (action === 'noop') {
      await bot.answerCallbackQuery(callbackQuery.id, { text: '⚠️ Você já está no primeiro/último slot!', show_alert: true });
      return;
    }

    const searchData = getSearchData(chatId);
    if (!searchData) {
      await bot.answerCallbackQuery(callbackQuery.id, { text: '⏰ Dados expirados! Faça uma nova busca.', show_alert: true });
      return;
    }

    if (searchData.userId && searchData.userId !== userId) {
      await bot.answerCallbackQuery(callbackQuery.id, { text: '🚫 Apenas o autor da busca pode navegar.', show_alert: true });
      return;
    }

    const { results, total, region, currentPage } = searchData;

    if (action === 'info') {
      await bot.answerCallbackQuery(callbackQuery.id, { text: `Você está no slot ${currentPage + 1} de ${total}`, show_alert: false });
      return;
    }

    let newPage = currentPage;
    if (action === 'prev') {
      if (currentPage <= 0) {
        await bot.answerCallbackQuery(callbackQuery.id, { text: '⚠️ Você já está no primeiro slot!', show_alert: true });
        return;
      }
      newPage = currentPage - 1;
    } else if (action === 'next') {
      if (currentPage >= total - 1) {
        await bot.answerCallbackQuery(callbackQuery.id, { text: '⚠️ Você já está no último slot!', show_alert: true });
        return;
      }
      newPage = currentPage + 1;
    } else {
      await bot.answerCallbackQuery(callbackQuery.id);
      return;
    }

    searchData.currentPage = newPage;
    saveSearchData(chatId, searchData);

    const guild = results[newPage];
    const text = formatSearchResult(guild, newPage, total, region);
    const keyboard = getSearchKeyboard(chatId, newPage, total);

    try {
      await bot.editMessageText(text, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: 'HTML',
        reply_markup: keyboard,
        ...(threadId ? { message_thread_id: threadId } : {})
      });
      await bot.answerCallbackQuery(callbackQuery.id);
    } catch (editError) {
      log('ERROR', `Erro ao editar mensagem: ${editError.message}`);
      await bot.answerCallbackQuery(callbackQuery.id, { text: 'Erro ao navegar. Tente novamente.', show_alert: true });
    }

    return;
  }

  const confirmKey = `${chatId}_${messageId}`;
  const pending = pendingConfirmations[confirmKey];

  if (!pending) {
    await bot.answerCallbackQuery(callbackQuery.id, { text: '⏰ Mensagem expirada.', show_alert: false });
    try { await safeDelete(chatId, messageId); } catch (e) {}
    if (message.reply_to_message) try { await safeDelete(chatId, message.reply_to_message.message_id); } catch (e) {}
    return;
  }

  if (pending.userId !== userId) {
    await bot.answerCallbackQuery(callbackQuery.id, { text: '🚫 Apenas o autor do comando pode confirmar.', show_alert: true });
    return;
  }

  const now = Date.now();
  if (now > pending.expireTime) {
    await bot.answerCallbackQuery(callbackQuery.id, { text: '⏰ Tempo esgotado!', show_alert: false });
    try { await safeDelete(chatId, messageId); } catch (e) {}
    if (pending.userMsgId) try { await safeDelete(chatId, pending.userMsgId); } catch (e) {}
    delete pendingConfirmations[confirmKey];
    return;
  }

  clearTimeout(pending.timeout);
  delete pendingConfirmations[confirmKey];

  const userMsgId = pending.userMsgId;
  const uid = pending.uid;
  const region = pending.region;
  const msgThreadId = pending.threadId;

  const editOptions = {
    chat_id: chatId,
    message_id: messageId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard()
  };
  if (msgThreadId) editOptions.message_thread_id = msgThreadId;

  if (data.startsWith('like_yes_')) {
    await bot.answerCallbackQuery(callbackQuery.id, { text: '✅ Confirmado! Enviando likes...' });

    await bot.editMessageText(`${EMOJIS.dado} <b>Adicionando likes, por favor aguarde...</b>`, editOptions);

    try {
      const response = await axios.get(`${FFS_DOMAIN}/likes`, {
        params: {
          uid: uid,
          region: region,
          token: 350,
          key: FFS_KEY
        },
        timeout: 10000,
      });

      const result = response.data;

      if (result.sucesso === true && result.status === 'SUCCESS_SEND') {
        const conta = result.data.conta;
        const likes = result.data.likes;

        if (likes.enviadas < 100) {
          const errorText = `
${EMOJIS.viajando} <b><u>Likes abaixo do mínimo!</u></b>
Foram enviados <code>${likes.enviadas.toLocaleString('pt-BR')}</code> likes, o mínimo é <code>100</code>.
Tente novamente com outro ID.
          `.trim();
          await bot.editMessageText(errorText, editOptions);
          if (userMsgId) scheduleDeletion(chatId, userMsgId, messageId);
          return;
        }

        const resultText = `
${EMOJIS.encantado} <b>Likes enviados com sucesso!</b>
⊹ <b>Conta</b>: <code>${conta.nome_conta}</code>
⊹ <b>ID</b>: <code>${conta.id_conta}</code> - <code>${conta.region}</code>
⊹ <b>Resultado</b>: <code>${Number(likes.antes).toLocaleString('pt-BR')} → ${Number(likes.depois).toLocaleString('pt-BR')}</code>
⊹ <b>Enviados</b>: <code>${likes.enviadas.toLocaleString('pt-BR')} likes</code>
⊹ <b>Tokens</b>: <code>${likes.tokens} tokens</code>
        `.trim();

        await bot.editMessageText(resultText, editOptions);
      } else {
        const errorMsg = result.mensagem || result.status || 'Erro desconhecido na API';
        const errorText = `
${EMOJIS.viajando} <b><u>${result.status || 'ERRO'}</u></b>
${errorMsg}
        `.trim();
        await bot.editMessageText(errorText, editOptions);
        if (userMsgId) scheduleDeletion(chatId, userMsgId, messageId);
      }
    } catch (error) {
      log('ERROR', `Erro ao processar /like para UID ${uid}: ${error.message}`);

      let errorText = `${EMOJIS.viajando} <b><u>Erro inesperado</u></b>\nTente novamente mais tarde.`;
      if (error.response) {
        const apiError = error.response.data;
        if (apiError && apiError.error) {
          errorText = `
${EMOJIS.viajando} <b><u>${apiError.error}</u></b>
${apiError.message || 'Sem detalhes adicionais.'}
          `.trim();
        } else if (apiError && apiError.mensagem) {
          errorText = `
${EMOJIS.viajando} <b><u>Erro da API</u></b>
${apiError.mensagem}
          `.trim();
        } else if (apiError && apiError.status) {
          errorText = `
${EMOJIS.viajando} <b><u>${apiError.status}</u></b>
${apiError.mensagem || 'Erro na requisição.'}
          `.trim();
        }
      } else if (error.code === 'ECONNABORTED') {
        errorText = `${EMOJIS.viajando} <b><u>Tempo limite excedido</u></b>\nA API pode estar ocupada.`;
      }

      await bot.editMessageText(errorText, editOptions);
      if (userMsgId) scheduleDeletion(chatId, userMsgId, messageId);
    }
  } else if (data.startsWith('like_no_')) {
    await bot.answerCallbackQuery(callbackQuery.id, { text: '❌ Operação cancelada.' });
    const cancelText = `
${EMOJIS.viajando} <b>Confirmação cancelada.</b>
    `.trim();
    await bot.editMessageText(cancelText, editOptions);
    if (userMsgId) scheduleDeletion(chatId, userMsgId, messageId);
  }
});

bot.onText(/\/info(?:\s+(\w+)\s+(\d+))?/, async (msg, match) => {
  const now = Date.now() / 1000;
  if (now - msg.date > 60) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;
  const region = match ? match[1] : null;
  const uid = match ? match[2] : null;

  if (chatId < 0) {
    const permCheck = await checkRequiredPermissions(chatId);
    if (!permCheck.ok) {
      await sendPermissionError(chatId, userMsgId, threadId, permCheck.missing);
      return;
    }
  }

  const rateCheck = checkRateLimit(userId);
  if (!rateCheck.allowed) {
    const rateText = `
${EMOJIS.duvida} <b><u>Coração acelerado!</u></b>
Aguarde <b>${rateCheck.remaining} segundos</b> para usar novamente.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const rateMsg = await bot.sendMessage(chatId, rateText, options);
    scheduleDeletion(chatId, userMsgId, rateMsg.message_id);
    return;
  }

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  if (!region || !uid) {
    const errorText = `
${EMOJIS.viajando} <b>Uso incorreto!</b>
⊹ Use: <code>/info REGIAO ID</code> (ex: <code>/info br 123456</code>)
⊹ Regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const regionUpper = region.toUpperCase();
  if (!REGIONS.includes(regionUpper)) {
    const errorText = `
${EMOJIS.viajando} <b>Região inválida!</b>
⊹ Use uma das regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const loadingMsg = await bot.sendMessage(chatId, `${EMOJIS.dado} <b>Buscando informações, aguarde...</b>`, {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard(),
    ...(threadId ? { message_thread_id: threadId } : {})
  });

  try {
    const response = await axios.get(`${FFS_DOMAIN}/player-info`, {
      params: {
        key: FFS_KEY,
        region: regionUpper.toLowerCase(),
        uid: uid
      },
      timeout: 10000,
    });

    const result = response.data;

    if (result.success === true && result.data) {
      const infoText = formatPlayerInfo(result.data);
      const finalText = infoText;

      await bot.editMessageText(finalText, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
    } else {
      const errorMsg = result.message || result.status || 'Jogador não encontrado ou dados indisponíveis.';
      const errorText = `
${EMOJIS.viajando} <b><u>Falha na consulta</u></b>
${errorMsg}
      `.trim();
      await bot.editMessageText(errorText, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
      scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
    }
  } catch (error) {
    log('ERROR', `Erro ao processar /info para UID ${uid}: ${error.message}`);
    let errorText = `${EMOJIS.viajando} <b><u>Erro inesperado</u></b>\nTente novamente mais tarde.`;
    if (error.response) {
      const apiError = error.response.data;
      if (apiError && apiError.message) {
        errorText = `
${EMOJIS.viajando} <b><u>Erro da API</u></b>
${apiError.message}
        `.trim();
      } else if (apiError && apiError.status) {
        errorText = `
${EMOJIS.viajando} <b><u>${apiError.status}</u></b>
${apiError.message || 'Erro na requisição.'}
        `.trim();
      }
    } else if (error.code === 'ECONNABORTED') {
      errorText = `${EMOJIS.viajando} <b><u>Tempo limite excedido</u></b>\nA API pode estar ocupada.`;
    }
    await bot.editMessageText(errorText, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard(),
      ...(threadId ? { message_thread_id: threadId } : {})
    });
    scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
  }
});

bot.onText(/\/guilda(?:\s+(\w+)\s+(\d+))?/, async (msg, match) => {
  const now = Date.now() / 1000;
  if (now - msg.date > 60) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;
  const region = match ? match[1] : null;
  const uid = match ? match[2] : null;

  if (chatId < 0) {
    const permCheck = await checkRequiredPermissions(chatId);
    if (!permCheck.ok) {
      await sendPermissionError(chatId, userMsgId, threadId, permCheck.missing);
      return;
    }
  }

  const rateCheck = checkRateLimit(userId);
  if (!rateCheck.allowed) {
    const rateText = `
${EMOJIS.duvida} <b><u>Coração acelerado!</u></b>
Aguarde <b>${rateCheck.remaining} segundos</b> para usar novamente.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const rateMsg = await bot.sendMessage(chatId, rateText, options);
    scheduleDeletion(chatId, userMsgId, rateMsg.message_id);
    return;
  }

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  if (!region || !uid) {
    const errorText = `
${EMOJIS.viajando} <b>Uso incorreto!</b>
⊹ Use: <code>/guilda REGIAO ID</code> (ex: <code>/guilda br 123456</code>)
⊹ Regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const regionUpper = region.toUpperCase();
  if (!REGIONS.includes(regionUpper)) {
    const errorText = `
${EMOJIS.viajando} <b>Região inválida!</b>
⊹ Use uma das regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const loadingMsg = await bot.sendMessage(chatId, `${EMOJIS.dado} <b>Buscando informações da guilda, aguarde...</b>`, {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard(),
    ...(threadId ? { message_thread_id: threadId } : {})
  });

  try {
    const guildResponse = await axios.get(`${FFS_DOMAIN}/guildas/info`, {
      params: {
        key: FFS_KEY,
        region: regionUpper.toLowerCase(),
        uid: uid
      },
      timeout: 10000,
    });

    const guildResult = guildResponse.data;

    if (guildResult.success === true && guildResult.data) {
      const infoText = formatGuildInfo(guildResult);
      const finalText = infoText;

      await bot.editMessageText(finalText, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
    } else {
      const errorMsg = guildResult.message || guildResult.status || 'Guilda não encontrada ou dados indisponíveis.';
      const errorText = `
${EMOJIS.viajando} <b><u>Falha na consulta</u></b>
${errorMsg}
      `.trim();
      await bot.editMessageText(errorText, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
      scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
    }
  } catch (error) {
    log('ERROR', `Erro ao processar /guilda para UID ${uid}: ${error.message}`);
    let errorText = `${EMOJIS.viajando} <b><u>Erro inesperado</u></b>\nTente novamente mais tarde.`;
    if (error.response) {
      const apiError = error.response.data;
      if (apiError && apiError.message) {
        errorText = `
${EMOJIS.viajando} <b><u>Erro da API</u></b>
${apiError.message}
        `.trim();
      } else if (apiError && apiError.status) {
        errorText = `
${EMOJIS.viajando} <b><u>${apiError.status}</u></b>
${apiError.message || 'Erro na requisição.'}
        `.trim();
      }
    } else if (error.code === 'ECONNABORTED') {
      errorText = `${EMOJIS.viajando} <b><u>Tempo limite excedido</u></b>\nA API pode estar ocupada.`;
    }
    await bot.editMessageText(errorText, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard(),
      ...(threadId ? { message_thread_id: threadId } : {})
    });
    scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
  }
});

bot.onText(/\/guildsearch(?:\s+(\w+)\s+(.+))?/, async (msg, match) => {
  const now = Date.now() / 1000;
  if (now - msg.date > 60) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;
  const region = match ? match[1] : null;
  const name = match ? match[2] : null;

  if (chatId < 0) {
    const permCheck = await checkRequiredPermissions(chatId);
    if (!permCheck.ok) {
      await sendPermissionError(chatId, userMsgId, threadId, permCheck.missing);
      return;
    }
  }

  const rateCheck = checkRateLimit(userId);
  if (!rateCheck.allowed) {
    const rateText = `
${EMOJIS.duvida} <b><u>Coração acelerado!</u></b>
Aguarde <b>${rateCheck.remaining} segundos</b> para usar novamente.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const rateMsg = await bot.sendMessage(chatId, rateText, options);
    scheduleDeletion(chatId, userMsgId, rateMsg.message_id);
    return;
  }

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  if (!region || !name) {
    const errorText = `
${EMOJIS.viajando} <b>Uso incorreto!</b>
⊹ Use: <code>/guildsearch REGIAO NOME</code> (ex: <code>/guildsearch br root</code>)
⊹ Regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const regionUpper = region.toUpperCase();
  if (!REGIONS.includes(regionUpper)) {
    const errorText = `
${EMOJIS.viajando} <b>Região inválida!</b>
⊹ Use uma das regiões suportadas: <code>/regions</code>
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const errorMsg = await bot.sendMessage(chatId, errorText, options);
    scheduleDeletion(chatId, userMsgId, errorMsg.message_id);
    return;
  }

  const loadingMsg = await bot.sendMessage(chatId, `${EMOJIS.dado} <b>Buscando guildas, aguarde...</b>`, {
    reply_to_message_id: userMsgId,
    parse_mode: 'HTML',
    reply_markup: getLinkKeyboard(),
    ...(threadId ? { message_thread_id: threadId } : {})
  });

  try {
    const response = await axios.get(`${FFS_DOMAIN}/guildas/search`, {
      params: {
        key: FFS_KEY,
        region: regionUpper.toLowerCase(),
        name: name.trim()
      },
      timeout: 10000,
    });

    const result = response.data;

    if (result.success === true && result.data && result.data.length > 0) {
      const total = result.total || result.data.length;
      const data = result.data;

      const searchData = {
        userId: userId,
        results: data,
        total: total,
        region: regionUpper,
        currentPage: 0,
        timestamp: Date.now()
      };
      saveSearchData(chatId, searchData);

      const firstGuild = data[0];
      const text = formatSearchResult(firstGuild, 0, total, regionUpper);
      const keyboard = getSearchKeyboard(chatId, 0, total);

      await bot.editMessageText(text, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: keyboard,
        ...(threadId ? { message_thread_id: threadId } : {})
      });
    } else {
      const errorMsg = result.message || result.status || 'Não foi encontrado nenhum dado.';
      const errorText = `
${EMOJIS.cross} <b><u>Nenhum resultado</u></b>
${errorMsg}
      `.trim();
      await bot.editMessageText(errorText, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
      scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
    }
  } catch (error) {
    log('ERROR', `Erro ao processar /guildsearch: ${error.message}`);
    let errorText = `${EMOJIS.viajando} <b><u>Erro inesperado</u></b>\nTente novamente mais tarde.`;
    if (error.response) {
      const apiError = error.response.data;
      if (apiError && apiError.message) {
        errorText = `
${EMOJIS.viajando} <b><u>Erro da API</u></b>
${apiError.message}
        `.trim();
      } else if (apiError && apiError.status) {
        errorText = `
${EMOJIS.viajando} <b><u>${apiError.status}</u></b>
${apiError.message || 'Erro na requisição.'}
        `.trim();
      }
    } else if (error.code === 'ECONNABORTED') {
      errorText = `${EMOJIS.viajando} <b><u>Tempo limite excedido</u></b>\nA API pode estar ocupada.`;
    }
    await bot.editMessageText(errorText, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard(),
      ...(threadId ? { message_thread_id: threadId } : {})
    });
    scheduleDeletion(chatId, userMsgId, loadingMsg.message_id);
  }
});

bot.onText(/\/source/, async (msg) => {
  const now = Date.now() / 1000;
  if (now - msg.date > 60) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const userMsgId = msg.message_id;
  const threadId = msg.message_thread_id;

  if (chatId < 0) {
    const permCheck = await checkRequiredPermissions(chatId);
    if (!permCheck.ok) {
      await sendPermissionError(chatId, userMsgId, threadId, permCheck.missing);
      return;
    }
  }

  const rateCheck = checkRateLimit(userId);
  if (!rateCheck.allowed) {
    const rateText = `
${EMOJIS.duvida} <b><u>Coração acelerado!</u></b>
Aguarde <b>${rateCheck.remaining} segundos</b> para usar novamente.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const rateMsg = await bot.sendMessage(chatId, rateText, options);
    scheduleDeletion(chatId, userMsgId, rateMsg.message_id);
    return;
  }

  const isMember = await isUserInChannel(userId);
  if (!isMember) {
    const warningText = `
${EMOJIS.suspiro} <b><u>Você precisa estar ingressado na <b>GGx</b>.</u></b>
Entre agora mesmo através do botão abaixo.
    `.trim();
    const options = {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard()
    };
    if (threadId) options.message_thread_id = threadId;
    const warningMsg = await bot.sendMessage(chatId, warningText, options);
    scheduleDeletion(chatId, userMsgId, warningMsg.message_id);
    return;
  }

  try {
    if (!fs.existsSync(SOURCE_ZIP)) {
      await bot.sendMessage(chatId, `${EMOJIS.cross} <b>Arquivo de código fonte não encontrado!</b>`, {
        reply_to_message_id: userMsgId,
        parse_mode: 'HTML',
        reply_markup: getLinkKeyboard(),
        ...(threadId ? { message_thread_id: threadId } : {})
      });
      return;
    }

    const stats = fs.statSync(SOURCE_ZIP);
    const fileSizeKB = (stats.size / 1024).toFixed(1);

    const text = `
${EMOJIS.nerd} <b>CÓDIGO FONTE DO FFs!</b>
⊹ <b>Código</b>: JavaScript (<code>.js</code>)
⊹ <b>Install + Start</b>: <code>bash start.sh</code>
⊹ <b>Versão</b>: <code>1.0.3</code>
⊹ <b>Peso total</b>: <code>${fileSizeKB} KB</code>

${EMOJIS.surpreso} <b>ALTERAÇÕES IMPORTANTES!</b>
⊹ Altere <code>"SEU_TOKEN_BOT"</code> pelo token do seu bot.
⊹ Altere <code>"SUA_KEY_FFS"</code> pela sua key da ffs.

https://freefireservices.com
    `.trim();

    await bot.sendDocument(chatId, SOURCE_ZIP, {
      caption: text,
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard(),
      ...(threadId ? { message_thread_id: threadId } : {})
    });
  } catch (error) {
    log('ERROR', `Erro ao enviar /source: ${error.message}`);
    await bot.sendMessage(chatId, `${EMOJIS.viajando} <b>Erro ao enviar o arquivo.</b>`, {
      reply_to_message_id: userMsgId,
      parse_mode: 'HTML',
      reply_markup: getLinkKeyboard(),
      ...(threadId ? { message_thread_id: threadId } : {})
    });
  }
});

bot.setMyCommands([
  { command: 'start', description: 'Iniciar o bot' },
  { command: 'like', description: 'Enviar likes (ex: /like br 123456)' },
  { command: 'info', description: 'Consultar informações (ex: /info br 123456)' },
  { command: 'guilda', description: 'Consultar informações da guilda (ex: /guilda br 123456)' },
  { command: 'guildsearch', description: 'Buscar guildas por nome (ex: /guildsearch br root)' },
  { command: 'source', description: 'Baixar código fonte do bot' },
  { command: 'regions', description: 'Listar regiões suportadas' }
]).catch(() => {});

bot.getMe().then((me) => {
  const startTime = Date.now();
  log('STARTING', `Bot iniciado: @${me.username}! - ping: ${Date.now() - startTime}ms`);
}).catch(() => {
  log('WARNING', 'Falha ao obter informações do bot, mas continuando...');
});

process.on('unhandledRejection', (reason) => {
  log('ERROR', `Unhandled Rejection: ${reason}`);
});

process.on('uncaughtException', (err) => {
  log('ERROR', `Uncaught Exception: ${err.message}`);
  process.exit(1);
});