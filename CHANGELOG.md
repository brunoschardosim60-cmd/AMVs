# Novidades

## 0.11.1

**Correção: a análise do episódio não fica mais horas parada.**

- **"Ouvindo falas e gritos" e "Procurando legenda gravada na imagem" sem travar (`@amv/analysis`):** o áudio do episódio (~90 MB) e a faixa da imagem com a legenda (~90 MB) passavam pela saída padrão do FFmpeg até a tela; no app instalado isso virava dezenas de milhares de mensagens e a etapa levava horas (a barra ficava parada em 8% ou em 97%). Agora o FFmpeg grava num arquivo temporário na pasta de cache, o progresso vem do `-progress` e o arquivo é lido uma vez no fim — igual à etapa de cortes. A música também é lida assim.
- **Forma de onda e quadros da análise visual pelo mesmo caminho (`@amv/media`, app):** a forma de onda grava o áudio num arquivo temporário e o vigia de travamento acompanha o `-progress`; no app instalado, qualquer saída binária do FFmpeg (quadros da análise visual local, quadros para a IA) vai para um arquivo temporário e é lida de uma vez, em vez de passar pela saída padrão.
- **Sobras apagadas:** arquivos temporários deixados por uma análise interrompida (app fechado no meio) são apagados na próxima análise e na abertura do app.

## 0.11.0

**AMV de nível profissional: cor viva com preto e branco só como destaque, vídeo suave no FPS do anime, legenda gravada escondida, tipografia nova, música entendida do começo ao fim e uma revisão final do diretor antes de entregar.**

- **Fim do AMV inteiro em preto e branco (`@amv/automv`):** o estilo "Discurso" pintava todos os planos de P&B e o automático o escolhia em episódios com muita fala. Agora o P&B é acento com orçamento (≤ ~12% do vídeo): o respiro antes do drop fica cinza e a cor explode na batida, e o "color pop" deixa só o personagem colorido (recorte por IA) sobre o fundo cinza. Uma trava na revisão final impede que qualquer caminho deixe mais de 15% do vídeo sem cor. Cenas "lavadas" (azuladas/cinzas) ganham vibrance sem estourar.
- **Vídeo suave (`@amv/automv`, `@amv/render`):** a montagem passa a usar o FPS do episódio (anime = 23,976). Exportar a 30 fps repetia 1 quadro a cada 4 (tremido). O zoom lento e o "punch" usavam recorte arredondado por quadro (zoompan/scale por quadro: ~0,7 px de solavanco por quadro, medido); agora usam `perspective` com subpixel (0,04 px). x264/x265 com `aq-mode=3` (menos faixas/banding em cenas escuras). Projeto novo começa em 23,976.
- **Legenda gravada na imagem (hardsub) (`@amv/analysis`, `@amv/automv`):** a análise do episódio detecta texto branco com contorno na base da tela (onde e quando aparece). Nos cortes da música o quadro sobe/aproxima o mínimo para a frase sair da tela; nas falas ela continua (é a tradução certa) e a nossa legenda duplicada sai.
- **Tipografia nova (`@amv/automv`, editor):** cada estilo virou UM visual coerente (sem misturar vazado + degradê + serifa itálica + aberração cromática na mesma frase). Fala é legenda limpa no rodapé (Manrope, frase normal) e nunca usa o estilo da letra; letra tem hierarquia por seção (verso discreto, refrão/drop maior com brilho) e karaokê pela cor. Um só sistema tipográfico por AMV (uma fonte de impacto, escolhida pelo estilo, + uma de frase), em vez de trocar de família a cada seção. A letra cinética é dividida por frase ("GRITO O SEU NOME / NO ESCURO", nunca "GRITO O / SEU NOME") e desce para o terço de baixo quando o verso passa sobre closes de rosto. Palavra destacada cresce a partir do próprio centro (não encosta mais na seguinte: "THEHELL").
- **Letra nunca em cima do rosto:** depois de gerar, o app recorta o personagem (IS-Net, o mesmo do color pop) em cada plano que tem letra ou fala de impacto no meio da tela e tira o texto de cima da cabeça (para baixo do rosto, ou para cima quando o personagem está embaixo; em close total, terço de baixo).
- **Fala de impacto:** o grito forte e curto ("O que é você?!", "Eu não vou desistir!") aparece grande, palavra por palavra no tempo da fala, na fonte de impacto do AMV e no terço de baixo — no máximo 2 por vídeo, a frase antes do drop primeiro. As outras falas seguem como legenda limpa no rodapé. Com a fala de impacto na tela, a legenda gravada do episódio sai do quadro (não aparece a mesma frase duas vezes).
- **Melhor trecho da música para 30 s, 45 s, 1 min, 2 min… (`bestMusicWindows`):** o trecho é escolhido pela intenção: luta explode cedo (drop a ~30%), superação sobe e explode depois da metade (~55%), emoção pega o refrão sem estourar. Começa e termina em frase da música (a duração varia até ±12% para isso), nunca corta logo depois de começar uma parte nem bem antes de uma explosão, não corta verso da letra no meio e prefere o trecho com o refrão. Refrão fraco não vale o drop principal. A tela mostra o trecho escolhido e o porquê, e a geração usa exatamente esse trecho (antes o plano criativo e a montagem podiam usar partes diferentes).
- **Arco da história no AMV longo (`story-arc.ts`):** não é mais o episódio do minuto 0 ao 25, é uma montagem com início, meio e fim amarrada à música: gancho na intro com cenas do fim (ele vencendo), clarão e volta ao começo, escalada nos versos/refrões, fundo do poço logo antes do drop (o respiro em P&B), explosão no drop com os golpes mais fortes da luta (o "BUM"), a virada seguindo a luta a partir de onde a ação começa (sem abrir o drop com conversa) e final com a vitória. Cada ato usa o seu trecho do episódio e anda em ordem dentro dele, então a mesma cena e os mesmos personagens seguem juntos; a cena de reserva também sai do trecho do ato. O motivo de cada clipe diz a que ato ele pertence.
- **Música do começo ao fim (`@amv/analysis`, `@amv/automv`, Gerar meu AMV):** seções detectadas também pela textura do som (timbre + harmonia por compasso), não só pelo volume — música comprimida virava um "refrão" de 2 minutos. Opção **Música inteira** (padrão no automático quando há episódio suficiente): o ritmo respira no verso e acelera no refrão/drop, e o AMV percorre o episódio do começo ao fim (calmaria nos versos, lutas no refrão/drop) em vez de repetir uma luta só. O plano anda pelo episódio no passo da música e guarda cenas para o final: numa música de 5 min, chegava ao fim do episódio na metade e embaralhava o resto. Planos fora de uma sequência detectada voltam a contar na ordem do episódio. O auto-reparo só troca repetição que o público percebe (os mesmos quadros duas vezes, ou o plano voltando longe dali) e busca o substituto no mesmo ponto da história — antes trocava ~90 planos por cenas soltas do episódio inteiro. Com pouco episódio para uma música longa, o ritmo junta cortes nos trechos calmos (o refrão/drop continua rápido) em vez de repetir cenas, e o torneio desconta pontos de quem repete trecho.
- **Sem créditos nem tela preta do episódio:** abertura/encerramento (trechos longos sem fala no começo/fim) ficam fora da montagem, e o corte desvia de fades/piscadas para preto de 3+ quadros (o mesmo critério do validador da exportação).
- **Linguagem das edições de referência (hype/rápido/superação):** "tinta de uma cor" — rajada de 2–3 cortes curtos de ação no refrão (nunca em cena escura, clarão ou conversa) pintados de preto → cor → branco no matiz da própria cena (fogo vermelho, magia azul/verde), com orçamento de 5% e longe do drop; clarão de 2–3 quadros no tempo 1 do refrão/drop (no máximo 1 a cada 2 compassos). Novo ajuste "Tinta de uma cor" no efeito Cor (preview e exportação usam a mesma conta).
- **Recorte do personagem para dar ênfase:** destaques em V2 também sem letra (color pop no drop e nos picos), com filete branco fino; com letra, a palavra passa atrás do personagem como antes.
- **Ritmo das edições de referência (rajadas):** no refrão/drop de luta, rápido e superação, compassos de cortes de 1 batida (às vezes meia, quando o contratempo soa) alternados com um plano segurado de 2 batidas; o compasso logo depois do drop é sempre rajada. A parte da música manda mais que o volume: verso e pré-refrão não recebem rajada mesmo com a música comprimida, intro/ponte/final respiram.
- **Clarão no golpe:** além do tempo 1 do refrão (agora a cada compasso em luta/rápido e a cada 2 em superação), o golpe que cai na batida ganha o "frame branco" das edições — nunca mais de ~1,5 por segundo.
- **Rampa de velocidade ("velocity"):** o plano segurado do refrão/drop chega acelerado e o golpe fica em câmera lenta na batida (ou, com o golpe no corte, o impacto fica lento e sai acelerando). Antes só existia com episódio no dobro do FPS do projeto — nunca acontecia com anime. A exportação interpola o movimento (`minterpolate` mci, com detecção de troca de cena) em vez de misturar quadros: sem "imagem dupla" no golpe. Depois da geração, o trecho lento é conferido quadro a quadro (FFmpeg `freezedetect`): onde o desenho fica parado depois do golpe, a câmera lenta sai e o plano ganha um empurrão de câmera suave — nunca um "congelado".
- **Palavra gigante atrás do personagem:** no drop, uma palavra enorme fica entre o vídeo e o personagem recortado (V1 → título → V2), como nas edições de referência. A palavra vem do campo novo "Palavra gigante" (ex.: o nome do personagem) ou da palavra forte da fala de impacto ("...isso se chama MEDO!"); sem nenhuma das duas, não inventa título. Se o recorte falhar, o título sai (nunca cobre o rosto).
- **Brilho (bloom):** novo efeito "Brilho" (halo de luz nas partes claras; preview e exportação com o mesmo limiar, raio e força), aplicado no refrão/drop de luta/superação em planos de luz média. Cor um pouco mais saturada e contrastada nesses trechos.
- **Clima no modo automático:** Automático, Luta, Superação, Rápido ou Emocional. O diretor escolhe trecho, ritmo, falas e efeitos, mas não troca a intenção pedida (nem nas variações do torneio).
- **Letra fora do rosto também quando o verso atravessa planos:** cada plano em que o texto aparece conta (antes só o plano do meio do texto, e o quadro lido podia cair fora do plano).
- **Tela "AMV pronto":** os pontos para conferir levam direto ao trecho na timeline; o que foi feito (recorte do personagem, letra afastada do rosto) aparece como informação, não como alerta; reserva de cena só vira aviso quando teve de reaproveitar trecho já usado.
- **Editor:** "Gerar meu AMV" em destaque quando o projeto ainda não tem vídeo; prévia maior na abertura (a timeline começa com até 48% da janela).
- **Análise do episódio não fica mais parada em 97%:** a procura de legenda gravada na imagem grava a faixa da imagem num arquivo temporário (como a etapa de cortes) em vez de mandar ~90 MB pela saída padrão do FFmpeg até a tela, o que no app instalado deixava a etapa lentíssima.
- **Revisão final do diretor (`final-polish.ts`):** nova camada depois do torneio e do auto-reparo: cor, P&B, legenda gravada, legendas (fala × letra, tempo de leitura, duplicadas), tela preta, cortes na batida e repetição. Cada ajuste fica no motivo do clipe e a tela "AMV pronto" mostra a lista.
- **Legendas da música por padrão:** "Extrair da música automaticamente" vem ligado; sem reconhecimento de voz, a geração segue e avisa.
- **Interface:** cartão "O que o diretor vai fazer" no automático, duração em m:ss, trecho da música explicado no modo música inteira.
- **Desenvolvimento:** a ponte do harness pode subir o analisador Python real (`AMV_ANALYZER=1`) para testar recorte IS-Net Anime no navegador.
- **Reanálise:** episódios (`e5`) e músicas (`m8`) são reanalisados uma vez ao abrir o projeto.

## 0.10.2

**Sincronia, ritmo de corte, tipografia legível e interface mais enxuta.**

- **Batidas, compassos e drop no lugar certo (`@amv/analysis`, análise `m7`):** intros esparsas (bumbo só no tempo 1 + chimbal no contratempo) não travam mais o rastreador meio tempo fora — trechos no contratempo são refeitos a partir da grade confiável vizinha (`correctOffbeatPhase`). Tempos fortes passam a usar grave + troca de acorde (antes saíam 1 batida adiantados). O drop é refinado pela entrada do subgrave (`refineDropTime` + `bassLevel`), inclusive quando um riser alto esconde o salto de energia; em músicas de teste com gabarito, o drop saía 0,45–2,1 s adiantado e agora cai a ±10 ms.
- **Ritmo por frase musical (`@amv/automv/rhythm-shaper`):** os cortes deixam de ser todos iguais (antes: 2 batidas, 2 batidas, 2 batidas… no drop inteiro). Padrões por compasso (2·1·1, 1·1·2, 2·2…), abertura de frase forte, "virada" no último compasso, aceleração antes do drop, golpe curto no tempo 1 do drop e trechos calmos alinhados ao compasso. Meias batidas só quando o contratempo realmente soa. Cortes quantizados com leve viés para o quadro anterior (imagem nunca atrasada em relação à batida).
- **Efeitos com critério:** tremida fora do drop só em tempo forte/acento e no máximo 1 por compasso (antes ~40% dos clipes). Modo misturar volta a alternar episódios.
- **Letra legível e coerente:** um estilo por seção da música (não muda palavra a palavra), mesma altura para o verso inteiro, cor da cena só no brilho/contorno (antes preenchia a letra com a cor do fundo), negativo só em fundo claro e "tela" só em fundo escuro, palavra presa no máximo 2,2 s, e a palavra entra no mesmo quadro do corte (nunca depois do canto).
- **Exportação:** validação de FPS aceita a taxa nominal/medida — no FFmpeg 6.x o vídeo juntado de trechos era reprovado (29,93 fps "médio") mesmo com todos os quadros no tempo certo.
- **Interface:** "Gerar meu AMV" sem jargão (Automático/Personalizar, "Incluir"), mapa musical sem notas técnicas, resultado com 4 números (duração, cortes, drop, golpes no tempo) e detalhes recolhidos, rodapé que não estoura e erro de transcrição em linguagem humana.

## 0.10.1

**Auditoria prática real da Inteligência Criativa, conexão integral de todos os motores por corte na geração final e correção do bloqueio de `_bz2.pyd` no instalador Windows NSIS.**

- **Conexão integral dos motores do `Creative Intelligence` em cada corte real (`@amv/automv`, `@amv/assistant`):** `generateInner` (`generate.ts`) agora consolida **respiração cinematográfica** e **governador anti-strobe** sobre a grade real de cortes, pontua `ContinuityEngine` + `SemanticAlignmentEngine` par a par em cada corte da timeline, aplica `phraseSync.recommendedSourceInS` no recorte da fonte, prioriza falas essenciais preservadas (`preservedDialogues` / `preservedDialogueSceneIds`), honra escopos não lineares (`late_hook`, `early_origin`, `climax_payoff`) e evita penalizar diálogo incompleto em planos `V1` mudos (`previousSpeechAudible`).
- **Auditoria pós-geração sobre a timeline real e torneio ponderado (`@amv/automv`):** adicionado `auditGeneratedTimelineDecisions` (`creative-intelligence.ts`) inspecionando os clipes reais gerados em `V1` e `Vozes` pós-reparo (cena selecionada, relação musical/semântica, continuidade com plano anterior e seguinte, alternativas rejeitadas, mapa vocal e `GlobalQualityReport`); `generateBestAmv` (`tournament.ts`) e `proposeGenerate` (`@amv/assistant`) constroem automaticamente a sessão criativa por variação e combinam a nota global independente (`25%`) na eleição do vencedor.
- **Correção definitiva de travamento do instalador NSIS em `analyzer\_internal\_bz2.pyd` (`src-tauri`):** `AnalyzerProcess::drop` e `RunEvent::Exit` em `apps/desktop/src-tauri/src/lib.rs` encerram a árvore completa do `analyzer.exe` (`taskkill /F /T /PID`), e `apps/desktop/src-tauri/nsis/hooks.nsh` (`NSIS_HOOK_PREINSTALL` / `NSIS_HOOK_PREUNINSTALL`) encerra instâncias residuais de `analyzer.exe` e `amv-studio.exe` antes de sobrescrever arquivos `.pyd`/`.dll` na atualização.
- **Verificação:** `pytest` (`19` aprovados, `1` ignorado), `pnpm typecheck` (`11` pacotes), `pnpm test` (`577` testes aprovados em `82` arquivos com FFmpeg real), `pnpm --filter @amv/desktop build` e validação prática com mídia real de anime e músicas reais nos 6 cenários editoriais (**A: Letra narrativa**, **B: Emocional com respiração**, **C: Combate coreografado**, **D: Não linear**, **E: Instrumental** e **F: Diálogos, L-cut e smart ducking**) exportados em `.mp4` e verificados via `ffprobe`.
- **Limitações novas:** nenhuma; a classificação semântica fina de personagens específicos sem legendas/biblioteca continua opcionalmente enriquecida por VLM externo quando configurado pelo usuário.

## 0.10.0

**Implementação completa do `AMV Creative Intelligence Engine` (Direção Narrativa Não Linear, Compreensão Musical e Visual Multiclasse, Alinhamento Semântico, Continuidade Coreográfica, Avaliação Global Independente e `Creative Direction Preview`).**

- **Motor de Compreensão Musical (`@amv/analysis/music-understanding`):** construção de grade real de compassos (`bars`), separação de trechos vocais × instrumentais, interpretação semântica e emocional contextualizada de letras em 18 eixos temáticos (adaptada ao contexto do anime e sem inventar semântica verbal em faixas instrumentais) e classificação tipológica da faixa (**Narrativa, Emocional, Combate, Instrumental, Híbrida**) com troca dinâmica de estratégia por seção.
- **Motor de Compreensão Visual Multiclasse (`@amv/analysis/visual-understanding`) e Cache por Hash:** análise contextual `SceneAnalysis` atribuindo classificações simultâneas nas 24 categorias semânticas (combate, preparação, ataque, defesa, esquiva, contra-ataque, impacto, transformação, superação, derrota, vitória, desespero, determinação, tristeza, felicidade, revelação, despedida, sacrifício, memória, reação, diálogo, suspense, descoberta e confronto emocional), estado físico do personagem, fases coreográficas, vetores direcionais e reutilização determinística em cache (`CreativeAnalysisCache`) entre múltiplos projetos.
- **Alinhamento Semântico (5 relações) + Diretor Narrativo Não Linear (`@amv/automv`):** avaliação `0–100` configurável cobrindo relações **literal, metafórica, emocional, contextual e contraste intencional** (nunca penalizado quando planejado) + sincronização sub-frasal (`impact_on_keyword`, `prep_before_lyric`, `hold_across_phrase`); suporte aos 12 modelos narrativos (incluindo abertura pelo clímax / *cold open* de fim de episódio, mosaico não linear entre episódios, flashbacks, antecipação, rivalidade, vingança, superação, transformação e encerramento intencional).
- **Continuidade Coreográfica, Decisão Global em Feixe e Avaliação Independente (`@amv/automv`):** `ContinuityRelation` + `NarrativeContextMemory` validando cadeias `preparação → ataque → impacto → reação` entre episódios diferentes, impedindo chicotes emocionais desconexos, protegendo falas essenciais completas com ducking contextual, aplicando **respiração cinematográfica** em trechos contemplativos e auditando a obra completa em 8 dimensões ponderadas (`GlobalQualityReview`).
- **Interface `Creative Direction Preview` e Consultas Editoriais (`apps/desktop`, `@amv/assistant`):** painel interativo pré-geração e pós-geração permitindo aprovar plano, trocar estratégia narrativa, escolher outra abertura, mudar clímax/encerramento, travar cenas, preservar falas, ajustar intensidade/relação música-imagem, solicitar nova proposta e consultar *"Por que você escolheu essa cena?"* e *"Encontre outra cena que combine melhor com essa frase"* na prévia, no Inspector e no Assistente (online e offline).
- **Verificação:** auditoria documentada em `docs/CREATIVE_INTELLIGENCE_AUDIT.md`, `pytest` (`services/analyzer`), `pnpm typecheck` (11 pacotes), `pnpm --filter @amv/desktop build` e suíte completa `pnpm test` (incluindo os 12 casos obrigatórios `Teste A` a `Teste L` e os 3 cenários completos de AMV em `creative-intelligence-spec.test.ts` + integração FFmpeg real).
- **Limitações novas:** nenhuma; a avaliação subjetiva/artística em episódios comerciais permanece documentada para revisão humana em `docs/VALIDACAO_REAL.md`, e cenas sem análise VLM mantêm confiança explícita moderada baseada nos sinais ópticos/acústicos locais medidos.

## 0.9.10

**Auditoria e correção em todas as camadas (Render FFmpeg, V1/V2/Legendas/Vozes/Efeitos, Sessão, Preview WebGL e Sidecar Rust/Python).**

- **Correção crítica de resolução na exportação com textos mesclados (`screen` / `difference`):** adicionado `split=2` no grafo `overlayOnto` de `packages/render/src/video.ts`; antes, o FFmpeg consumia a camada base duas vezes sem dividi-la e conectava o segundo pad ao vídeo bruto de origem (ex.: `1280×720`), fazendo toda exportação em `1080p`/`1440p`/`4K` falhar na validação final de resolução.
- **Fim do clipping digital em AAC e do excesso de ruído em `Vozes` e `Efeitos`:** reservada margem de teto (`-1.0 dBFS`) no `alimiter` (`packages/render/src/audio.ts`) contra picos inter-sample da codificação AAC; tornados seletivos e mais suaves os acentos de `Efeitos` (`hits-only`) e limitados os transientes `Golpe anime` em `Vozes` (máx. 3 por montagem espaçados ≥ 5,5 s, desligados por padrão no modo manual).
- **Higienização automática de projetos legados e de todas as trilhas (`V1`, `V2`, `Legendas`, Biblioteca):** `sanitizeLoadedProject` (`session.ts`) limpa automaticamente recortes heurísticos quebrados (`canvas-matting`), órfãos `Recorte · ...` da biblioteca (`MediaPanel.tsx`, `ProjectScreen.tsx`, `GenerateDialog.tsx`), instâncias duplicadas de `color` em `auto-repair.ts` e sobreposições residuais de `1 µs` em `V1` (`baseClip`); desativada extração cega de letra por padrão (com `vadFilter: true` quando acionada), definido estilo padrão nítido `anime-impact` (`blendMode: 'normal'`) e agrupados conectivos curtos em `splitKineticChunks`.
- **Blindagem de Preview, Toasts de erro e Sidecar no Windows:** protegidos `ColorGradeGpu` (`texImage2D`), `captureVideoFrame` e `renderAt` (`player.ts`) contra `SecurityError` em canvas; filtrados `AbortError`/`ResizeObserver` com deduplicação em `errors.ts`; adicionado `CREATE_NO_WINDOW` em `src-tauri/src/lib.rs` (sem janelas pretas de console ao iniciar o analisador) e conferência de `/cutout/status` em `package_windows.py`.
- **Verificação:** `cargo check` em `src-tauri`, `pytest` em `services/analyzer`, `pnpm typecheck`, `pnpm --filter @amv/desktop build` e suíte completa `pnpm test` validados com mídia sintética e integração FFmpeg (além de teste fim a fim sobre projeto real de 116 janelas).
- **Limitações novas:** nenhuma.

## 0.9.9

**Fluxo simplificado de download do vídeo ("Baixar vídeo" + escolha direta de qualidade) e correção definitiva dos bloqueios de exportação no Windows.**

- **Fluxo simples de download e qualidade:** botão principal renomeado para **Baixar vídeo** no topo do projeto e adicionado diretamente na tela pós-geração (**AMV gerado**); `ExportDialog` redesenhado com 3 cartões diretos de qualidade em MP4 universal (**Leve e Rápido · 720p HD**, **Alta Qualidade · 1080p Full HD** recomendado por padrão e **Máxima · Ultra HD 1440p/4K**), mantendo formatos, FPS, encoders e CRF/bitrate recolhidos em **Opções avançadas**.
- **Correção de permissões de arquivo e discos secundários no Tauri Windows:** expandido `fs:scope` e `opener:allow-open-path` em `capabilities/default.json` para pastas padrão do usuário (`$DOWNLOAD`, `$VIDEO`, `$DESKTOP`, `$DOCUMENT`, `$HOME`, `$APPCACHE`, etc.) e adicionado fallback automático em `renderProject` quando o escopo do diálogo `save()` autoriza apenas o caminho final ou quando a exportação cruza unidades de disco (`C:` → `D:`), além de retentativa de limpeza de temporários contra locks transitórios do Windows Defender.
- **Fim do botão travado por teste de GPU, congelamento em textos e falso erro no último quadro:** removido o bloqueio do botão de download durante a sondagem de hardware (com timeout de 4 s por encoder em `video.ts`), adicionada tolerância de arredondamento de borda de concatenação em `validateVideoOutput`, eliminada divisão por zero em keyframes simultâneos (`gainCurve` e `keyframeExpr`) e acelerado `rasterizeText` com cache de quadros estáveis (`textSteadyKey`) e escrita de PNGs em lotes paralelos.
- **Verificação:** `pnpm typecheck`, `pnpm --filter @amv/desktop build` e suíte completa (`pnpm test`, incluindo novo teste de exportação sob escopo restrito e entre discos) validados com mídia sintética e integração FFmpeg.
- **Limitações novas:** nenhuma.

## 0.9.8

**Alinhamento do workflow de Release no GitHub Actions com a concorrência controlada de testes (`--workspace-concurrency=2`) e PATH do FFmpeg empacotado.**

- **Pipeline de Release Windows:** alinhado `.github/workflows/release.yml` e `package.json` com `.github/workflows/ci.yml` (`--workspace-concurrency=2` e `GITHUB_PATH` do FFmpeg) para evitar contenção de CPU durante os testes de integração FFmpeg em runners Windows antes de assinar e publicar o instalador.
- **Verificação:** `pnpm --filter @amv/desktop test` e `pnpm typecheck` validados localmente; workflow `CI` de `main` já aprovado no GitHub Actions.
- **Limitações novas:** nenhuma.

## 0.9.7

**Reconstrução do recorte de personagem (V2): segmentação neural real IS-Net Anime (ONNX DirectML GPU), recorte em vídeo transparente em movimento 1:1 e eliminação definitiva do fallback heurístico que despedaçava cenas escuras.**

- **Fim dos recortes quebrados e com borda branca:** removido completamente o fallback heurístico por cor de borda + arestas (`canvasAnimeCutoutPng` / `anime-matting` em quadros reais), que apagava roupas/cabelos escuros em cenas noturnas e desenhava anéis brancos ao redor de blocos de compressão.
- **Segmentação neural real `IS-Net Anime` (`isnetis.onnx`) + GPU DirectML no Windows:** incluído `onnxruntime-directml` no runtime empacotado do analisador Windows (`package_windows.py`, `ci.yml` e `release.yml`), com download automático em cache de `isnetis.onnx` no primeiro uso, redimensionamento bilinear, remoção morfológica de ilhas de ruído isoladas no fundo, descontaminação de cor nas bordas e `stroke_px = 0` por padrão.
- **Recorte em vídeo em movimento (`WebM VP9 yuva420p`) e registro 1:1 em `V2`:** novo endpoint `/cutout/clip` que segmenta o trecho quadro a quadro com suavização temporal e gera vídeo transparente VP9 Alpha sincronizado 1:1 em escala, posição, cor e keyframes com `V1` (sem congelar uma estátua estática sobre lutas em movimento); preservado canal alfa em `libvpx-vp9`, `lut3d` (`rgba`) e `rgbashift` (`gbrap`) na exportação FFmpeg, e ocultadas camadas internas `alpha-cutout` da biblioteca de mídias. Quando o motor neural não está disponível, `upgradeGeneratedV2Cutouts` limpa o `V2` provisório e mantém a letra nítida na frente em vez de inventar recortes defeituosos.
- **Verificação:** `pytest` em `services/analyzer`, `pnpm typecheck`, `pnpm --filter @amv/desktop build` e `pnpm -r --workspace-concurrency=2 test` validados com mídia sintética e integração FFmpeg.
- **Limitações novas:** o primeiro uso do recorte neural `IS-Net Anime` requer conexão com a internet uma única vez para baixar e gravar em cache o modelo `isnetis.onnx` (~176 MB); sem ele, o gerador mantém o texto na frente do vídeo sem criar recortes falsos.

## 0.9.6

**Seleção inteligente da melhor parte da música, mixagem anti-abafamento e controles completos de edição pós-geração de letras, legendas e música.**

- **Melhor parte da música & fim do som abafado:** `chooseMusicRange` e `suggestMusicRanges` (`packages/automv/src/music-selection.ts`) agora avaliam a energia sustentada pós-drop e o contraste dinâmico para escolher o verdadeiro clímax quando há múltiplos drops ou quando a faixa não possui drop explícito (localizando o refrão principal); cortes visuais gerados em `V1` saem silenciados (`-60 dB`), `automaticDuckingGain` ignora clipes inaudíveis e micro-impactos (`Golpe anime`), e o ducking inteligente protege seções de alta energia contra quedas excessivas de volume sem atravessar o drop.
- **Controle completo de letras e legendas pós-geração:** novo módulo puro `packages/subtitles/src/post-edit.ts` e barra pós-geração em `SubtitlesPanel` + `Timeline` com **Editar letra inteira** (editor multilinha em lote com localizar/substituir mantendo tempos e estilos), **Separar Letras × Falas** em trilhas independentes, **Explodir em palavras** (alinhado às batidas), **Juntar em frase**, **Dividir no cursor**, conversão de caixa (`AA`/`Aa`/`aa`), troca de fonte/tamanho/cor/posição em lote, **Copiar estilo para toda a trilha** e criação rápida de legendas/trilhas (tudo com `Ctrl+Z`).
- **Controle pós-geração da música e do áudio das cenas:** novo painel `MusicPostControls` no Inspector, na barra rápida da timeline e no modal de áudio para ouvir e deslizar o trecho da música, saltar em 1 clique para as melhores partes sugeridas, alternar o equilíbrio **Música × Falas** (`Sem abafar 0 dB`, `Suave -6 dB`, `Inteligente`, `Forte -16 dB`) e ligar/desligar o som original de cenas específicas em `V1`.
- **Verificação:** `pnpm typecheck`, `pnpm --filter @amv/desktop build` e suíte completa (`pnpm -r --workspace-concurrency=2 test`) validados apenas com mídia sintética e integração FFmpeg.
- **Limitações novas:** nenhuma limitação nova introduzida; a validação subjetiva de mixagem e leitura em episódios comerciais permanece `PENDENTE` em `docs/VALIDACAO_REAL.md`.

## 0.9.5

**Estabilização do preview com textos animados e cortes rápidos, eliminação de corrida em undo/redo de importação, blindagem numérica na pontuação e protocolo de validação real.**

- **Preview fluido na entrada e sequência de textos:** desacoplada a rasterização dos glifos (`renderTextSpriteCanvas`, em canvas recortado) do envelope quadro a quadro (`evalTextEnvelope` para `pop`, `slide`, `fade`, `blur`, `keyframes` e `shake`), com pré-aquecimento antecipado antes da entrada do texto e da próxima palavra ativa, além de espaçamento nativo sem repetir desfoque Gaussiano caractere a caractere.
- **Fim do retorno/mensagem indevida no vídeo:** eliminada a realimentação em que `Preview.tsx` interpretava atrasos de renderização como seek manual e rebobinava o relógio; limitado o pool de mídia abaixo do teto de 6 conexões HTTP/1.1 simultâneas de `asset.localhost` no WebView2; descartados quadros antigos de preload em seeks distantes e absorvidos engasgos de thread principal no relógio.
- **Robustez e concorrência:** corrigida corrida em `JobQueue.enqueue`, `atomicOutput` e `ProjectSession.process` ao desfazer e refazer importações em sequência; blindados `scoreSceneCandidate` e `scoreAssemblyQuality` contra `NaN`/`Infinity` e divisão por zero; adicionado timeout explícito no fallback do sidecar Python de recorte.
- **Documentação e protocolo de estabilização:** criados `docs/BASELINE.md`, `docs/VALIDACAO_REAL.md` (todos os itens de mídia real marcados como `PENDENTE`) e `docs/PROPOSTA_MODO_PRO.md`; consolidados `docs/LIMITATIONS.md`, `docs/STATUS.md`, `docs/ROADMAP.md` e `README.md`; removidos caracteres corrompidos e caminhos pessoais do repositório.
- **Verificação:** `pnpm typecheck`, `pnpm --filter @amv/desktop build` e suíte automatizada (`pnpm -r --workspace-concurrency=2 test`) validados apenas com mídia sintética e testes unitários/integração FFmpeg.
- **Limitações novas:** nenhuma funcionalidade nova; a fluidez e a paridade visual em episódios reais no WebView2 permanecem `PENDENTE` de execução humana conforme `docs/VALIDACAO_REAL.md`.

## 0.9.4

**Redução de re-renderizações no HUD Raio-X e no Inspector de texto durante a reprodução.**

- **Desempenho do preview:** o Raio-X (HUD) passou a atualizar ~3×/s durante a reprodução (acompanhando na hora quando pausado) e a seção de texto do Inspector deixou de re-renderizar a cada quadro fora da prévia de palavra.
- **Pré-carregamento de cortes:** ajustada a janela de pré-carregamento e captura do primeiro quadro nos slots de vídeo.
- **Verificação:** `pnpm typecheck`, build Vite e testes de `apps/desktop` validados apenas com mídia sintética.
- **Limitações novas:** o aumento do pool de conexões pré-carregadas e os textos com entrada animada ainda podiam causar contenção no WebView2 (corrigido na `0.9.5`).

## 0.9.3

**Cache de estado estável por palavra ativa em legendas cronometradas no preview.**

- **Preview:** adicionados `activeWordIndex` e `textSteadyKey` para reaproveitar o quadro de texto entre trocas de palavra quando não há animação contínua de entrada/saída.
- **Verificação:** `pnpm typecheck`, build Vite e testes de `apps/desktop` validados apenas com mídia sintética.
- **Limitações novas:** presets com `sheen`, `chromaticAberration`, `keyframes` de escala ou `animationIn` ainda redesenhavam fora do cache (corrigido na `0.9.5`).

## 0.9.2

**Invalidação correta do cache de texto ao editar legendas, piso de legibilidade e ligação de recortes V2 na geração.**

- **Legendas:** incluída assinatura do conteúdo/estilo na chave do cache de texto do preview para refletir edições imediatamente.
- **Legibilidade:** sombra mínima de segurança em textos sem contorno/brilho no preview e contorno/sombra mínimos para textos pequenos em `harmonizeTextClipsWithScenes`.
- **Geração:** conectada `upgradeGeneratedV2Cutouts` ao fluxo final do `GenerateDialog` com fallback não bloqueante.
- **Verificação:** `pnpm typecheck`, build Vite e suíte completa de testes validados apenas com mídia sintética.
- **Limitações novas:** o piso de sombra automática do preview aplica-se ao canvas e à harmonização; validação em episódios reais pendente.

## 0.9.1

**Cache inicial para textos estáticos, buffer isolado para modos de mesclagem no preview e blend RGBA no FFmpeg.**

- **Preview:** textos totalmente estáticos cacheados em canvas off-screen e composição em camada isolada para `blendMode` diferente de `normal` (evitando dupla inversão entre contorno e preenchimento).
- **Render:** filtro de mesclagem alterado de `yuva420p` para `rgba` em `packages/render` para preservar croma.
- **Recortes:** extraídas `generateCutoutPngForSource` e `upgradeGeneratedV2Cutouts` em `cutout.ts`.
- **Verificação:** `pnpm typecheck`, build Vite e suíte completa de testes validados apenas com mídia sintética.
- **Limitações novas:** a chave inicial do cache estático não incluía edições no texto do mesmo clipe (corrigido na `0.9.2`).

## 0.9.0

**Modo Livre com Diretor Mestre unificado, análise visual 10× mais rápida e rigorosa, correção profunda de fluidez/travamentos no preview e na timeline, HUD Raio-X de leitura ao vivo e Central de Leitura com auto-reparo e harmonização em 1 clique.**

- **Correção de Fluidez & Zero Travamentos no Preview e na Timeline:** prévia configurada em `Proxy leve` por padrão; eliminação de re-seeks redundantes na entrada dos cortes pré-carregados (pré-carregamento de até 2 clipes com pool aquecido de 20 decodificadores); pausa automática do loop de renderização quando ocioso; e isolamento completo da leitura do playhead para zerar re-renderizações de `Timeline`, `Preview` e `Inspector` durante a reprodução.
- **Modo Livre · Diretor Mestre Unificado + Torneio Multi-Candidato:** um clique para avaliar 5 montagens candidatas com nota auditável (`0..100` em Técnica, Sincronia, Variedade, Arco em 3 Atos e Fusão) unificando cortes na batida, tipografia dinâmica por seção, mesclagem com o vídeo, recortes de personagem `V2`, falas em frestas sem vocal denso e áudio sincronizado dos golpes.
- **Análise Visual Local Mais Rápida e Rigorosa:** extração paralela com 6 workers e salvamento em disco por lotes; penalização anti-clone entre planos parecidos (`fingerprint` / similaridade visual); bloqueio de quadros mortos/sem nitidez (`deadFrameScore`) e faixas de créditos (`textClutterScore`) já na seleção e no auto-reparo.
- **Leitura Audiovisual & Melhorias em 1 Clique:** novo botão **Raio-X** no Preview (lendo seção, energia, distância da batida em ms, paleta/nitidez da cena e CPS/contraste da legenda), **Central de Leitura** no diagnóstico com **Auto-reparar tudo** e **Harmonizar legendas c/ vídeo**, **Golpe na batida**, **Sugestões inteligentes para este corte** no Inspector, **Ler vocais da música** e transcrição ultrarrápida por trechos selecionados em Legendas, marcadores de seção na régua e novos atalhos (`O` / `Alt+S` ouvir isolado, `[`/`]` entre cortes, `,`/`.` entre batidas).

## 0.8.0

**Tipografia mesclada com o vídeo e com as cores do fundo, novas fontes reais de AMV, edição direta clicável/arrastável na tela de Preview, escuta isolada de qualquer clipe clicado, legenda de falas garantida, sincronia vocal cravada, arco Início–Meio–Fim e sons focados em golpes.**

- **Tipografia Mesclada com o Vídeo, Cores do Fundo e Recortes:** embutidas offline `Russo One`, `Permanent Marker`, `Teko` 700, `Playfair Display Variable` (itálico), `Black Ops One` e `Bungee`; modos reais de mesclagem com o vídeo (`difference` / Inversão Negativa, `exclusion`, `hardlight`, `dodge`, `screen`, `overlay`) com paridade 100% entre Preview e FFmpeg; novo preenchimento **Texto Vazado (`hollow`)** deixando o vídeo/fogo brilhar por dentro das letras; **Faixa Katana Mangá** diagonal (zero caixas pretas retangulares nas letras); amostragem automática das cores dominantes da cena (`dominantColors`) para harmonizar gradiente, glow e Hero Word; e recortes de profundidade (`V2` + `behindCutout`) no Drop e nos picos de impacto da música.
- **Edição Direta na Tela de Preview:** clique direto em qualquer texto ou camada sobreposta no vídeo para selecionar e arrastar na hora; 4 alças de canto para redimensionar + alça superior de rotação; duplo-clique abre editor de texto inline sobre o vídeo; e barra flutuante rápida na própria tela (fonte, estilo, mesclagem com o vídeo, cor, texto vazado, atrás de V2, ouvir cena e recortar V2).
- **Isolar e Escutar o Clipe Clicado (Solo / Audition):** botão **Ouvir só este clipe** (`Headphones` + atalho `S`) direto no clipe selecionado na timeline (inclusive em clipes curtos), na barra rápida, no Preview e no Inspector — isola instantaneamente falas, efeitos, música ou o áudio original de uma cena de vídeo em V1, além de botão **Solo (`S`)** nos cabeçalhos de trilha.
- **Sincronização Cravada + Legenda da Fala Garantida:** ancoragem exata de letras nos timestamps reais das palavras cantadas (cortando silêncio instrumental pré-vocal do Whisper sem VAD e dividindo pausas `>= 0,52 s`); prioridade para falas legendadas + transcrição rápida apenas das janelas curtas (`2–5 s`) das falas escolhidas em episódios longos (`>= 3 min`), exibidas em itálico cinematográfico limpo na base.
- **Arco Completo (Início, Meio e Fim) + Sons Apenas dos Golpes:** progressão cronológica balanceada pelos 3 atos da luta com `fade_in` de abertura e `fade_out` de encerramento; novo modo padrão **Apenas golpes e impactos (`hits-only`)** com síntese `v2` (`hit` + `clash`) e micro-burst (`0,24 s`) do som real do golpe no anime sincronizado no impacto.

## 0.7.0

**AMV Studio Pro: fontes reais embutidas, tipografia 3D / Hero Word / RGB Split / Sheen, auto-reframe de anime + Zoom-Through + Velocity suave, isolamento vocal + eco no drop, recorte de personagem em V2 com letra passando atrás e interface enxuta.**

- **Tipografia Pro com Fontes Reais Embutidas:** embutidas no app `Anton`, `Bebas Neue`, `Cinzel Variable` e `Montserrat Variable` (paridade total entre Preview e Exportação), com **Hero Word** (duas fontes/escala/inclinação na palavra-chave), **Extrusão 3D**, **Duplo Contorno**, **RGB Split**, **Reflexo Sheen** e **Motion Blur** nas entradas rápidas.
- **Cortes, Auto-Reframe de Anime, Transição Zoom-Through e Velocity Suave:** foco automático em personagem/rosto de anime (`subjectFocus` + `focusTrajectory`) evitando hardsubs na base e explosões nas bordas com pan suave em 9:16; reserva automática de abertura/encerramento (OP/ED) em episódios longos; nova transição `zoom_through`; margem automática de overscan contra borda preta em `shake`; e interpolação suave `minterpolate` em trechos de slow-motion.
- **Voz Limpa nas Falas + Sincronia Percussiva/Vocal:** isolamento central de voz (`voiceIsolation`) e cauda de eco dramática antes do drop (`echoTail`) nas falas dos personagens; ponderação percussiva (bumbo/caixa vs sustentação harmônica) no detector de batidas; e pré-filtragem vocal antes do alinhamento de letras no Whisper.
- **Recorte de Personagem Real + Texto Atrás do Personagem (`behindCutout`):** motor de recorte `/cutout/frame` (ONNX DirectML GPU no Windows + fallback instantâneo zero-dependência em Python e Canvas), botão de 1 clique **Recortar personagem (V2 + letra atrás)** no Inspector, novas máscaras `subject-focus` e `manga-slash`, e opção **Destacar personagem no drop (letra atrás)** no gerador automático.
- **Limpeza de Textos na Interface e Documentação:** remoção de blocos prolixos, avisos duplicados e parágrafos longos no diálogo pós-geração, Inspector e Legendas, além do arquivamento de relatórios históricos em `docs/archive/`.

## 0.6.32

**Revisão profunda do auto-reparo (troca automática de cenas repetidas, segurança de limites na mesclagem de micro-cortes, storyboard pós-reparo) e prévia de tipografia lado a lado com Letra + Fala.**

- **Auto-reparo de repetições (`autoRepairAssembly`):** além de suavizar saltos de luminosidade e mesclar micro-cortes `< 180 ms`, agora substitui automaticamente cenas repetidas por planos inéditos do mesmo episódio; a mesclagem de micro-cortes também valida contiguidade e limites do plano original (`shot.endS`) para nunca invadir a cena seguinte, e o storyboard/resumo reflete o estado real pós-reparo.
- **Anti-repetição mais preciso no gerador:** subdivisão de planos longos (`>= 4,4 s`) nos estilos dinâmicos preservando planos longos inteiros em `Emocional`, e busca automática de janela de tempo livre em `srcIn` quando um trecho já foi usado.
- **Diferenciação visual garantida em todas as combinações + prévia lado a lado:** no gerador, o seletor de tipografia e a prévia ao vivo **Como fica na tela** agora aparecem lado a lado (exibindo também uma linha de amostra da **Fala** quando letra e fala estão ativas juntas), e escolher `Discreto (base da tela)` para a letra faz a fala usar estilo contrastado (`anime-impact`).
- **Menos falsos positivos em andamento variável:** `detectVariableTempo` agora exige variação consistente em múltiplas janelas antes de sinalizar andamento variável em músicas de BPM fixo.
- **CI Windows mais estável:** concorrência de testes limitada a 2 pacotes paralelos para evitar contenção de CPU nos testes de FFmpeg.

## 0.6.31

**Auto-reparo pós-geração, anti-repetição de cenas, tradução em lote com cache em disco, diferenciação visual entre letra e fala, andamento variável/compasso e instalador em pasta única.**

- **Auto-reparo automático na revisão (`autoRepairAssembly`):** a revisão pós-geração executa até 2 passadas automáticas para suavizar saltos de luminosidade (`±0,65 EV`), mesclar micro-cortes abaixo de 180 ms quando há margem na fonte e eliminar sobreposições de legendas, reportando o que foi corrigido automaticamente.
- **Anti-repetição e cor preservada em lutas:** planos longos (`>= 4 s`) são subdivididos em trechos não sobrepostos, intervalos usados são rastreados para não repetir o mesmo recorte, cenas muito escuras são evitadas nas pontas e lutas/estilos de impacto mantêm cores vivas (sem vinheta escura indevida).
- **Diferenciação visual entre letra da música e legenda de fala:** quando ambos aparecem no mesmo AMV, a legenda da fala recebe estilo, fonte, cor e posição vertical distintos da letra da música.
- **Tradução rápida em lote + cache persistente:** `translateLinesFree` agrupa até 14 linhas em 4 requisições paralelas, pula trechos já em português e persiste traduções em disco (`translate-cache.json`) para reuso instantâneo.
- **Sincronia musical e de letras aprimorada:** detecção de andamento variável (`tempoVariable`) com rastreador de batidas relaxado e compassos `3/4`, `4/4` e `6/8` em `@amv/analysis`; novo botão **Auto-sync** no painel de Legendas para alinhar deslocamento global às batidas detectadas.
- **Pasta única no Windows (NSIS `currentUser`):** instalador consolidado em `%LOCALAPPDATA%\AMV Studio` (removido MSI duplicado), sobrescrevendo a mesma pasta a cada atualização.
- **Documentação consolidada e SAM2 marcado como experimental:** remoção de roadmaps duplicados, arquivamento dos benchmarks de SAM2 em `docs/archive/`, atualização de `docs/STATUS.md` e `docs/LIMITATIONS.md`, e criação do checklist `docs/TESTE_MANUAL_WINDOWS.md`.

## 0.6.30

**Edição direta na Timeline, falas em narração por cima dos cortes de ação (`voiceover`) e prévia visual ao vivo da tipografia.**

- **Edição Direta pela Timeline:** clicar em qualquer clipe da timeline (`Legendas`, `V1`/`V2`, `Música`) seleciona o clipe, move o playhead para mostrar no Preview, abre automaticamente o painel de **Propriedades** já posicionado na seção principal (`Texto` no topo com botão `Traduzir PT-BR`, `ClipRangePreview` no topo para vídeo e `Áudio` no topo) e exibe a **Barra de Edição Rápida** logo abaixo da barra `Adicionar` (texto editável inline, tradução unitária ou da trilha inteira para PT-BR, estilo, tamanho, posição, corte, velocidade, enquadramento e transição). Duplo clique ou o botão **Modificar** abre o modal completo com `ClipRangePreview`, ajuste livre de entrada/saída e seletor de cenas do episódio (`Usar esta cena`).
- **Falas em Narração sobre Cortes de Ação (`voiceover` / `hybrid`):** novo seletor **Modo das falas** (`Narração sobre cenas de ação (estilo Edit)`, `Misto (cena no drop + narração na ação)` e `Mostrar cena original da fala`), ampliando o limite para até 6 falas distribuídas antes e depois do drop sobre os cortes rápidos na batida em `V1`, com destaque palavra a palavra sincronizado (`wordAnimation`) e punch de entrada nas legendas das falas.
- **Prévia Visual Ao Vivo da Tipografia ("Como fica na tela"):** cartão de prévia em tempo real e 6 pílulas visuais clicáveis (`IMPACTO`, `NEON`, `ÉPICO`, `MANGÁ`, `CINEMA`, `DIÁLOGO`) no gerador automático, além de amostra visual ao vivo ao lado do seletor de estilos na aba `Biblioteca > Legendas`.

## 0.6.29

**Arquitetura Music-First, tipografia cinética explosiva na batida, tradução PT-BR garantida em 5 camadas e prévias completas de Cenas e Falas.**

- **Arquitetura Music-First:** a fila de processamento (`session.ts`) prioriza a análise musical antes dos vídeos; o diálogo de geração agora coloca **1. Música (guia o corte e o ritmo)** e o **Modo guiado pela música** (`Batida + Letra Cinética`, `Puro Ritmo & Batida`, `Batida + Versos`, `História + Clímax`) no topo, extraindo, sincronizando e traduzindo a letra antes de escolher cenas visuais compatíveis em bilíngue (EN + PT-BR).
- **Tipografia Cinética Explosiva (`kinetic-words`):** modo de explosão por palavras-chave (1–2 palavras em caixa alta centralizadas na tela, `transform.y = 0`) cravadas na batida com animação punch de escala (`1.28 → 1.0`), fontes de impacto (`Impact`, `Cinzel`, `Trebuchet MS`), contorno espaçado alinhado (`strokeSpaced`) e brilho neon sem caixa preta.
- **Tradução PT-BR Garantida em 5 Camadas:** escopo HTTP ampliado (`https://**`) em `capabilities/default.json`, fallback `globalThis.fetch` no wrapper Tauri, endpoint secundário (`clients5.google.com`) em `translate.ts`, tradução automática ao importar/extrair em `SubtitlesPanel.tsx` e passe de verificação pós-`generateAmv` (`translateGeneratedClips`) garantindo que nenhuma legenda ou letra fique sem conversão para Português quando PT-BR está ativo.
- **Prévias de Cenas e Falas Completas:** sidebar da Biblioteca ampliada para `300px`, timestamps/durações preservados sem corte pelo nome do arquivo, fusão de falas curtas fragmentadas (`<= 0,85 s`) e player de prévia customizado (`Só trecho` / `Contínuo`, expansão `-0.5s` / `+1s`, `Início`/`Fim` desbloqueados e botão `Ampliar` em modal).
- **Limpeza de UI:** remoção de blocos de texto explicativos redundantes no gerador e seletor compacto de estilos de legenda.

## 0.6.28

**Prévia em 1080p nativo, áudio contínuo sem efeito gangorra nas falas, narrativa com início/meio/fim e legendas sem tarja preta.**

- **Qualidade 1080p na Prévia:** o editor e a Biblioteca (`Mídia`, `Cenas` e `Falas`) agora usam `Original` e `100%` por padrão para vídeos H.264/VP9/AV1 8-bit compatíveis (`.mp4`/`.mov`/`.webm`), eliminando o aspecto borrado do proxy 540p/50%.
- **Música sem disputar com a voz:** os intervalos de ducking automático e manual agora fundem pausas curtas entre falas (`<= 2,2 s`–`2,5 s`), mantendo a música suavemente abaixada durante todo o bloco de diálogo em vez de subir e descer a cada segundo. No modo Discurso, o áudio embutido de `V1` também é silenciado para evitar eco.
- **Começo, meio e fim consistentes:** corrige `recommendStyle` para que episódios longos com lutas não caiam automaticamente em `Discurso` P&B, ordena cronologicamente as falas escolhidas no modo Discurso e abre janela progressiva no modo Luta para percorrer abertura, clímax e desfecho do confronto.
- **Legendas limpas sem cobrir hardsubs:** remove a tarja preta opaca (`box`) das legendas de fala mantendo contorno forte + sombra, e adiciona a opção `Escrever legenda das falas na tela` para desativar facilmente em episódios que já têm legenda gravada no vídeo.

## 0.6.27

**Prévia com áudio na Biblioteca, tradução automática garantida para PT-BR, reconhecimento ampliado de falas e alinhamento de letras entre idiomas.**

- **Prévia com vídeo e áudio antes de editar:** todas as abas da Biblioteca (`Mídia`, `Cenas` e `Falas`) agora permitem assistir e escutar episódios, músicas, cenas cortadas e falas diretamente no painel (com botão de repetir trecho e `+ Na timeline`). Redimensionar a qualidade do preview também redesenha o quadro pausado na hora.
- **Mais falas captadas e sempre em Português:** ajusta os parâmetros do Silero VAD e amplia o fallback sem VAD quando o episódio retorna poucas falas, além de preencher falas extras mesmo em músicas energéticas e aumentar o padrão de 1 para 2 falas.
- **Tradução automática garantida sem chave externa:** falas em japonês/inglês (tanto na geração quanto na aba `Falas` ou `Legendas`) agora são traduzidas automaticamente para Português (Brasil) mesmo sem configurar Ollama/API paga no Assistente, e os textos traduzidos ficam salvos na aba `Biblioteca > Falas`.
- **Letra da música em PT alinhada mesmo com áudio em inglês e extração direta:** permite colar letra em Português sobre música em inglês/japonês, traduz automaticamente versos extraídos do vocal com `Extrair letra do áudio (PT-BR)` e promove tempos por palavra para destacar a tipografia animada na tela.
- **Tipografia Anime também nas falas:** o preset tipográfico escolhido no gerador (`Anime · impacto`, `Anime · neon`, `Anime · mangá`, `Anime · ouro épico`, `Anime · diálogo`) passa a estilizar também as legendas das falas dos personagens.

## 0.6.26

**Letras sincronizadas de verdade, falas visíveis, filtro estrito de personagem/luta, tipografia anime e recortes cinematográficos.**

- **Sincronização de letras corrigida:** desliga o filtro VAD do Whisper ao transcrever vocais cantados (com fallback automático sem VAD quando vazio), tolera pequenas variações de transcrição em música cantada, importa diretamente letras coladas com tempos (.LRC/.SRT/.VTT) e sincroniza automaticamente letras digitadas ao clicar em Gerar AMV.
- **Falas dos personagens preservadas:** corrige o bloqueio que escondia legendas em português/inglês em animes com áudio original japonês, encaixa falas mesmo em músicas energéticas ou sem drop e evita retranscrever episódios que já têm legendas embutidas.
- **Respeito rigoroso a luta e personagem escolhidos:** falas e preenchimentos de fallback nunca mais misturam cenas ou falas de outra luta nem de outro personagem quando você escolhe uma luta específica ou filtra por personagem.
- **Tipografia Anime e recortes rápidos:** 5 novos estilos de tipografia (`Anime · diálogo`, `Anime · impacto`, `Anime · neon`, `Anime · mangá`, `Anime · ouro épico`) disponíveis na geração, no Inspetor e na aba Legendas; presets de 1 clique no Inspetor (`Destaque 1,16×`, `Close 1,32×`, `Cinemascope`, `Painel Mangá`, `Punch no corte` e `Zoom dramático`) e movimento de câmera suave em planos longos e falas.
- **Motor de montagem e editor evoluídos:** pontuação por continuidade/contraste de paleta de cor, encaixe cena×slot, respiro narrativo e anti-monotonia; sugestão de cenas por letra/clima/quadros via IA configurada; ideias de música (YouTube/Spotify); comparador A/B de trecho; prévia Proxy/Original com liberação de GPU/áudio; avaliador audiovisual com início atrasado, encerramento abrupto (com correção 1-clique) e score por dimensão.

## 0.6.25

**Detecta travamento da forma de onda mesmo quando o FFmpeg continua enviando pequenos blocos de dados.**

- O watchdog agora exige avanço real de pelo menos 5 segundos de áudio em até 90 segundos, em vez de reiniciar com qualquer byte recebido.
- Mostra o tempo de áudio decodificado na lista de tarefas para diferenciar progresso lento de travamento.
- Informa erro específico quando o FFmpeg não avança e interrompe somente a geração da forma de onda.

## 0.6.24

**Evita travamentos indefinidos na geração da forma de onda.**

- Limita a decodificação ao tempo de duração informado para o arquivo, evitando processar caudas de áudio fora da timeline.
- Detecta quando o FFmpeg deixa de enviar PCM por 90 segundos, encerra somente o job da forma de onda e permite que a importação continue.
- Corrige uma condição de corrida no cancelamento do sidecar durante sua inicialização.

## 0.6.23

**Letras digitadas e legendas automáticas traduzidas no Gerar AMV.**

- Permite escrever ou colar a letra diretamente no gerador e sincronizar os versos com a música por meio de transcrição local; os arquivos .LRC e .SRT continuam compatíveis.
- Usa os tempos reconhecidos para alinhar as linhas. Trechos que não correspondem à transcrição são sinalizados, sem inventar marcações de tempo.
- Transcreve localmente as falas das faixas de áudio dos episódios e permite manter o idioma original ou traduzir para português (Brasil), inglês, espanhol, francês, japonês, alemão, italiano, coreano e chinês.
- Preserva o texto original junto da tradução e evita exibir legendas incompatíveis com a faixa de áudio selecionada.
- Armazena transcrições em cache para reduzir reconhecimentos repetidos e remove arquivos WAV temporários após salvar o resultado.

## 0.6.22

**Direção editorial e seleção de cenas mais consistentes no Auto AMV.**

- Define um objetivo editorial antes da montagem e aplica as prioridades/limites na seleção de cenas, não apenas na descrição do estilo.
- Adiciona storyboard por seção musical, com origem, função narrativa e justificativa para os cortes.
- Inclui uma segunda revisão técnica da montagem, com evidências e estados verificado, parcial ou indisponível; só corrige automaticamente problemas seguros.
- Permite análise semântica profunda de todas as cenas como opção explícita; completa também a análise visual local pendente antes da geração.
- Melhora a seleção de falas, favorecendo frases completas e específicas sem descartar gritos que realmente tenham impacto.
- Torna o foco em luta mais cuidadoso com a ordem das sequências e com rótulos visuais que indicam cenas que não são combate.

## 0.6.21

**Continuidade de personagens mais consistente entre cortes.**

- O Auto AMV agora considera personagens confiavelmente identificados nos últimos planos, não apenas no corte imediatamente anterior.
- Reaparições do mesmo personagem em múltiplos planos recentes recebem um bônus moderado de continuidade; cenas sem evidência confiável não são penalizadas.
- Mantida a distinção entre evidência visual confirmada e rótulos incertos: a heurística não inventa identidade nem força continuidade.

## 0.6.20

**Melhorias na montagem automática, continuidade visual e estabilidade do render.**

- Seleção de cenas com melhor cobertura da timeline, reserva segura e alertas quando não há material adequado.
- Melhor posicionamento de letras em impactos, com preservação dos tempos de palavras.
- Movimento de câmera discreto em planos longos e cortes alinhados aos frames.
- Pontuação visual mais criteriosa para brilho, exposição e movimento.
- Medição de fala associada à faixa de áudio correta, evitando compensação cruzada entre idiomas.
- Escalonamento final Lanczos e correções de render.
- Atualização automática preparada para esta versão.

## Não lançado — refinamentos do Auto AMV (14/11/2026)

- **Cobertura de timeline com segurança:** slots sem escolha tentam uma cena de reserva, mas respeitam o limite de fonte de 0,6×; se nenhuma cena couber, o gerador avisa em vez de ultrapassar a cena original.
- **Letras preservadas:** letras que cruzam um impacto podem terminar antes dele ou começar depois; linhas curtas tentam permanecer por 0,9 s sem invadir a próxima linha.
- **Movimento mais orgânico:** push-in/pull-out discreto em planos longos sem movimento de impacto; cortes curtos não recebem zoom automático.
- **Cortes alinhados a frames:** fronteiras dos slots são quantizadas à taxa racional do projeto para evitar cortes entre quadros.
- **Seleção de cenas:** pontuação penaliza visibilidade muito baixa, superexposição e planos quase parados em trechos musicais agitados; cenas marcadas como quase pretas ficam em reserva e só entram se nenhum plano normal couber no slot.
- **Cor com moderação:** exposição/sombras são levantadas em cenas escuras utilizáveis; contraste/saturação ou vinheta variam levemente com energia quando o estilo não fornece uma grade.
- **Vozes mais consistentes:** a análise estima dB RMS p90 na banda vocal por fala; o ganho compensa diferenças entre episódios com limite de ±4 dB somente quando a faixa medida é a faixa escolhida. Não é medição LUFS nem substitui escuta/true-peak.
  A versão de análise do episódio passa de e3 para e4 para recalcular o dado em caches antigos.
- **Render mais nítido:** escalonamento final usa Lanczos. Proxy continua em 540p/CRF 26 para preservar fluidez e espaço; não aumentamos seu custo por padrão.

## 0.6.19

**Geração de vídeo garantida de primeira, fim de repetições em vídeos longos (45s+), transições suaves sem telas pretas e progresso da IA**
- **Geração de vídeo garantida de primeira tentativa**: Adiciona fallback inteligente que puxa tomadas dinâmicas do restante do episódio caso a seleção de luta fique restrita, além de tolerância adaptativa de cadência (`len * 0.45`), garantindo que a timeline sempre receba clipes de vídeo e áudio completos de primeira, sem nunca gerar apenas a faixa de música.
- **Eliminação da repetição dos últimos 15 segundos em vídeos longos (45s / 60s)**: Quando uma luta isolada possui menos segundos de material do que a duração desejada do AMV, o motor agora complementa automaticamente o conjunto com as próximas sequências dinâmicas do episódio e cicla suavemente as cenas menos utilizadas, sem nunca ficar travado nos cortes finais da tomada.
- **Remoção de telas pretas prolongadas nas transições**: Substitui o mergulho escuro (`dip_black`) de 0,7s em cenas calmas por `dissolve` suave e cortes diretos de ritmo natural; `dip_black` fica restrito a saltos de contraste extremo e com duração máxima de 0,2s.
- **Decaimento animado no efeito de separação RGB (*glitch*)**: O efeito `rgb_split` agora diminui gradualmente sua intensidade ao longo do tempo do impacto, criando um efeito de pulso orgânico no drop.
- **Indicador de progresso e síntese multi-etapas da IA**: O diálogo de geração agora apresenta um overlay com o progresso de cada fase da inteligência (mapeamento de batidas, exame de personagens e coreografia, casamento semântico de letras e sincronia de golpes), mostrando com clareza o processamento e a análise profunda executada.

## 0.6.18

**Inteligência semântica de letra vs cena, presets inteligentes por episódio, capa heroica automática e suporte bilíngue (PT/EN)**
- **Casamento semântico automático de letra com cena (determinístico e local)**: Motor de análise semântica que relaciona versos da música com as características visuais e narrativas das cenas (7 temas fundamentais: combate/confronto, poder/determinação, fogo/chamas, escuridão/noite, luz/brilho, emoção/dor/lágrimas e velocidade/movimento), além de cruzar falas do personagem que coincidam com a letra da música. Funciona de forma 100% local, instantânea e sem depender de APIs externas.
- **Preset inteligente de configuração por episódio ("Configuração Ideal")**: Analisa o anime e a música para gerar um perfil personalizado pré-ajustado em um clique na interface (estilo recomendado, intensidade dos cortes calibrada por BPM, direção editorial, duração sugerida, foco em luta, falas marcantes e idioma). O usuário pode aplicar todas as configurações ideais com um único botão ("Aplicar Tudo Ajustado").
- **Seleção inteligente de capa heroica (Hero Cover Frame)**: Algoritmo que escolhe automaticamente o melhor quadro do episódio/luta para servir de pôster e capa, avaliando exposição equilibrada (evitando clarões estourados e telas pretas), nitidez/densidade de bordas, centralização do personagem (`centerOfVisualMass`) e o ápice coreográfico de impacto.
- **Proteção contra mistura desordenada de personagens**: Reforça a continuidade narrativa penalizando a troca repentina de personagens e lutas distintas sem justificativa musical (`-0.28`), mantendo sequências coerentes e conectadas.
- **Suporte a legendas bilíngues (Português e Inglês)**: O sistema de legendas cinéticas agora suporta e detecta faixas de legendas em português (`pt`/`por`) e inglês (`en`/`eng`), armazenando os textos traduzidos e mantendo a fala original sincronizada.

## 0.6.17

**Geração de AMV aprimorada: inteligência de luta, recortes focados nos personagens, legendas cinéticas com tradução e continuidade coreográfica**
- **Inteligência de luta vs momentos calmos**: Discriminação explícita de cenas de combate e impacto nos momentos de alta energia musical (≥ 70%), penalizando cenas calmas no clímax e reservando cenas atmosféricas/diálogos para aberturas e estrofes calmas (≤ 35%).
- **Recorte inteligente focado no personagem ("Punch-in" e enquadramento)**: Centraliza dinamicamente os personagens no quadro com zoom de ênfase de 8% a 14% guiado pelo centro de massa visual (`centerOfVisualMass`) em golpes, falas e momentos de impacto.
- **Continuidade coreográfica de combate ("Cenas Conectadas")**: Bonifica cortes sequenciais imediatos (< 4 s) dentro da mesma sequência de batalha, preservando a fluidez da ação e a direção do movimento.
- **Legendas cinéticas e suporte a tradução em português**: Integra legendas com tipografia dinâmica, brilho (*glow*), gradientes de cor no clímax e detecção automática de traduções em português (`pt`) das falas dos episódios, exibindo o texto traduzido e preservando o idioma original nos metadados.
- **Efeito rítmico de separação RGB (*glitch*)**: Adiciona efeito de separação cromática RGB de curta duração em impactos no drop e golpes de combate de alta energia.

## 0.6.16

**Elimina congelamento/lentidão no player e acelera renderização de vídeo**
- **Elimina seeks repetitivos a cada 50 ms**: Corrige a dependência de re-render no componente `Preview`, que disparava `setProject` e `needsSeek` continuamente a cada avanço do playhead, causando travamento do decodificador de vídeo.
- **Renderização direta de vídeo sem cópias intermediárias**: O frame de vídeo agora é desenhado diretamente no canvas principal da GPU sem clonagem desnecessária para buffers de 2D em cada frame.
- **Aceleração direta de cor por GPU**: Gradações de cor simples (brilho, contraste, saturação e exposição) agora utilizam filtros compostos diretamente pelo hardware sem roundtrips caros de textura WebGL2/CPU.
- **Limite otimizado de decodificadores**: Ajusta os slots de mídia ativos para respeitar os limites de sessões de hardware D3D11/Media Foundation no Windows.

## 0.6.15

**Aceleração de cortes pré-drop, micro-pulsos de batida e transições dinâmicas**
- **Correção da cadência de cortes pré-drop**: Corrige o cálculo da distância temporal até o drop em faixas de música com offset inicial (`drop - cur`), ativando a aceleração frenética de cortes nos 2,5 segundos que antecedem o impacto do clímax.
- **Micro-pulsos de batida ("Beat Punch")**: Adiciona uma animação sutil de pulso de escala (2 a 4% com decaimento suave em ~110 ms) em cortes que coincidem com acentos de graves e entradas energéticas.
- **Transição de impacto luminoso (`dip_white`)**: Aplica clarões de transição expressivos em cortes de impacto fora do drop com movimento de câmera compatível.
- **Contraste dramático no drop**: O algoritmo de pontuação favorece transições de iluminação contrastante (cena escura de tensão seguida de clímax visual iluminado) na entrada do drop.

## 0.6.14

**Aprimora o algoritmo de geração de AMV (enquadramento, anti-repetição, pontos de corte inteligentes e transições)**
- **Progressão fluida de enquadramento**: Premia transições naturais de escala de plano (aberto → médio → primeiro plano) e penaliza saltos abruptos ou planos repetidos em sequência.
- **Anti-repetição inteligente**: Penaliza cenas e sequências reutilizadas recentemente na mesma geração, garantindo maior variedade visual.
- **Seleção inteligente de ponto de entrada (`srcIn`)**: Em cenas mais longas que o corte musical, centraliza a ação nos momentos de pico de velocidade/movimento ou impacto, em vez de um corte aleatório.
- **Transição de zoom dinâmico**: Adiciona efeito de zoom rápido para cortes de impacto fora do drop com movimento de câmera detectado.
- **Beam Search adaptativo**: Aumenta o espaço de busca quando há mais candidatos, explorando melhores combinações narrativas.

## 0.6.13

**Corrige o carregamento do vídeo recortado e elimina travamento/tela preta no player**
- Sincroniza o primeiro corte gerado pelo Auto AMV diretamente no preview e reposiciona o playhead ao aplicar.
- Corrige o loop infinito de seek no preview eliminando o congelamento e a tela preta ao reproduzir.
- Aumenta os slots de mídia ativos, protege elementos em reprodução contra descarte no mesmo quadro e evita conexões concorrentes desnecessárias para áudios inaudíveis.
- Otimiza o processamento de cor com fallback acelerado por GPU 2D e adiciona buffer preservado no WebGL2.

## 0.6.12

**Estabiliza o preview e respeita a faixa de áudio selecionada**
- Reduz seeks corretivos repetidos no áudio durante a reprodução, evitando cortes e vibração; mantém a correção de drift visual em desvios grandes.
- Gera proxies AAC para faixas alternativas do vídeo e usa o `streamIndex` escolhido no preview e na montagem automática.
- Preserva o último quadro válido enquanto o próximo quadro é buscado, evitando flashes pretos durante seeks.
- Testes automatizados passaram; reprodução manual no WebView2 e validação com o episódio/música do usuário ainda precisam ser feitas.

## 0.6.11

**Corrige a abertura e a mixagem do estilo Discurso**
- A primeira fala e sua imagem agora começam em 0 s, sem quadro preto inicial.
- A música permanece no ganho normal fora das falas e abaixa temporariamente durante cada trecho falado, voltando em seguida.
- Testes de regressão cobrem o início da imagem e a curva de ducking da música.

## 0.6.10

**Editor visual e montagem de ação mais cuidadosos**
- A interface do editor, preview, timeline, tela inicial e ferramentas recebeu uma atualização visual consistente, mantendo os fluxos e estados reais existentes.
- O Auto AMV pode posicionar recortes dentro do plano conforme eventos de movimento local confiáveis, sem cruzar o corte original.
- A geração oferece rampas de velocidade condicionadas à ação e ao FPS medido: desaceleração breve em impactos e aceleração em preparações visuais confiáveis. Fontes VFR ou com cadência insuficiente não recebem slow motion automático.
- Zoom animado no impacto e tremida curta deixam de ser sorteados: dependem de evidência de ação e sincronização musical. O golpe continua alinhado à batida quando a rampa é aceita.
- A atualização automática foi validada ao atualizar o app instalado de v0.6.9 para v0.6.10; a conferência completa do editor no WebView2 e a comparação com mídia real autorizada continuam pendentes.

## 0.6.9

**Montagem mais contínua e áudio mais previsível**
- Quando as cenas preferidas não servem para um corte, a montagem procura alternativas próximas na mesma sequência antes de saltar para outra parte do episódio. A reutilização preserva o progresso narrativo e evita reiniciar a cronologia.
- As curvas manuais de volume para falas/drop não recebem também o ducking automático, evitando reduções duplicadas. O preview e a exportação respeitam o modo definido no clipe.
- A comparação local com episódio e música completos melhorou a continuidade e os golpes sinalizados como sincronizados; ainda há repetição, saltos e um quadro preto a revisar. Consulte a limitação documentada antes de exportar.

## 0.6.8

**Música, letra e cena mais conectadas**
- A biblioteca ranqueia faixas pela análise real e pela compatibilidade da energia com as cenas escolhidas, e explica os motivos.
- A análise semântica opcional relaciona até seis versos sincronizados com cenas e diálogos amostrados; correspondências fortes influenciam a montagem e podem manter a legenda sobre um impacto. Exige ação explícita e pode consumir cota do modelo.
- Falas com maior pontuação de impacto aparecem em fonte maior.
- Tradução automática de letras ainda não está ligada à geração: para exibir uma letra traduzida, importe um arquivo temporizado já traduzido.

## 0.6.7

**Estilo aberto e montagem com mais ritmo**
- O modo **Aberto · o app escolhe** recomenda um estilo a partir do BPM, energia, cenas, falas, letra sincronizada e rótulos visuais já analisados; mostra o motivo e não usa chamadas extras de IA.
- Novo estilo **Impacto rápido**: cortes podem acontecer a cada meia batida e favorecem cenas marcadas como ação/impacto; em músicas lentas, o limite mínimo evita cortes quase invisíveis.
- Seleção de episódios na geração ganhou ações Todos/Nenhum e mostra quantas cenas e lutas foram analisadas por episódio. A geração considera só os episódios marcados e procura as melhores lutas disponíveis.
- O estilo Emocional dá mais peso a cenas calmas e, quando a análise visual opcional existe, a cenas rotuladas como tristeza/calma.

## 0.6.6

**Revisar e montar cenas**
- A aba Cenas permite pré-visualizar cada trecho pelo proxy, marcar vários e ajustar início/fim antes de montar.
- "Juntar e adicionar" coloca os trechos em sequência no fim da trilha de vídeo; cada cena continua um clipe editável separado e o conjunto pode ser desfeito de uma vez.
- As configurações de IA agora rolam dentro da janela quando a tela é baixa, mantendo Salvar e Cancelar sempre acessíveis.

## 0.6.5

**Frases e letras mais integradas ao AMV**
- Falas longas entram em grupos curtos de palavras, com animação pop e saída em fade no mesmo ritmo da fala.
- Letras aparecem em frases curtas, com destaque dourado e entrada pop; se o começo do verso estiver muito perto, o texto encaixa na batida mais próxima.
- Trechos de letra são omitidos durante falas e impactos importantes, incluindo o drop, para não competir com o momento visual. O app informa quando isso acontecer.
- Animações em textos curtos agora ajustam a duração ao tempo do clipe para aparecerem por completo.

## 0.6.4

**Sincronizar letras sem tempo**
- Importe um arquivo `.txt` com uma linha por verso e selecione o clipe da música na trilha Música.
- O faster-whisper transcreve a faixa de áudio localmente; o app compara as palavras reconhecidas com os versos em ordem, respeitando o ponto de entrada e a velocidade do clipe.
- Os versos encontrados viram clipes de texto editáveis na timeline. O app informa as linhas incertas ou não encontradas; revise a sincronização antes de exportar.
- O áudio original não é modificado nem enviado. O modelo pode precisar ser baixado na primeira execução; canto e pronúncia ainda podem afetar a precisão.

## 0.6.3

**Conferir e corrigir as batidas**
- A biblioteca mostra as batidas sobre a curva de energia da música; a timeline do editor continua mostrando batidas, compassos e drops.
- Corrija BPM detectado pela metade ou pelo dobro com ×2 / ÷2, ou toque quatro vezes junto com a música para definir BPM e fase.
- A correção atualiza a grade completa, os compassos, o BPM exibido e o cache compartilhado da faixa, valendo também para montagens futuras. O áudio original não é alterado.
- A correção manual é de andamento constante; músicas com mudanças de tempo ainda precisam de detecção por trechos.

## Transcrição local com progresso e seleção de áudio (0.6.3)

- O painel de legendas permite escolher episódio, stream de áudio, modelo e idioma, e inserir as falas como clipes de texto editáveis nos trechos correspondentes do episódio. O stream escolhido é extraído para WAV mono no cache; o original nunca é alterado.
- Se já houver legendas no mesmo trecho, o app pede confirmação antes de substituí-las.
- O app inicia o analisador local autenticado com token aleatório e porta local; o áudio não é enviado para provedores externos.
- A API usa jobs `POST /speech/jobs`, `GET /speech/jobs/{id}` e `DELETE /speech/jobs/{id}` para progresso por segmento e cancelamento. O app tenta cancelar cooperativamente e encerra o processo do analisador se o job não parar em 5 s.
- Usa faster-whisper em CPU/int8, com modelos `tiny`, `base`, `small`, `medium` ou `large-v3`; idioma pode ser automático ou informado.
- O runtime Windows é empacotado com PyInstaller no instalador; o CI também testa a API empacotada. Os pesos do modelo continuam sendo baixados sob demanda na primeira transcrição. A validação com áudio/modelo reais ainda está pendente.

## 0.6.2

**Encaixe de cenas com contexto de música**
- A análise visual considera o estilo/intensidade escolhidos, BPM, seções, drop e até seis frases de impacto da letra importada; quando disponíveis, também recebe as falas/legendas do trecho analisado.
- Cada cena agora recebe rótulos estruturados de ação, emoção, intensidade visual e confiança, além de personagem/luta. A montagem combina a intensidade visual com a análise local e favorece ação no refrão/drop e cenas mais calmas em trechos suaves.
- O áudio e o vídeo completos nunca são enviados: somente quadros amostrados e o contexto textual/musical resumido. Serviço externo continua dependendo do consentimento nas configurações de IA; Ollama mantém os dados localmente.
- A análise visual é refeita nesta versão para produzir os novos rótulos. A qualidade com uma chave Gemini e mídia real ainda precisa de validação.

## 0.6.1

**Análise visual detalhada**
- Em "Gerar meu AMV", escolha entre priorizar só cenas de luta ou analisar todas as cenas do episódio.
- O modo detalhado usa 3 quadros por cena, inclui cenas escuras, não tem o limite de 120 cenas e reanalisa cenas que antes só tinham uma amostra.
- As amostras são combinadas para reduzir rótulos inconsistentes; a estimativa de quadros/chamadas aparece antes de iniciar. Análise interrompida pode ser retomada.
- Reconhecimento de personagens ainda depende do modelo de visão e não garante identidade; na nuvem, os quadros são enviados ao provedor e podem gerar custo.

## 0.6.0 (incluído na 0.6.1)

**Sincronia com a música**
- **Drop com precisão de batida**: o drop era procurado só a cada 4 compassos, então um drop fora dessa grade era perdido (3 de 7 casos de teste) ou detectado 1,4–1,8 s atrasado, e o clarão/tremida caía quase 2 s fora do momento certo. Agora o drop é achado no primeiro golpe forte.
- Corrigido um desvio de ~24 ms: toda batida era detectada adiantada em relação ao golpe real. Agora o erro médio é ~0,2 ms (pior caso ~5 ms, antes 36 ms). As músicas são reanalisadas sozinhas na primeira vez.
- **Ajuste fino da sincronia**: na geração, antecipe ou atrase cortes, drop e falas em até 500 ms sem deslocar a música. Útil para corrigir um atraso constante; não elimina deriva em faixas com andamento variável.
- **Golpe na batida**: cada cena forte entra com o instante do impacto logo depois do corte (no drop, quase junto), em vez de o corte cair em qualquer ponto da cena.
- **Trecho da música que combina**: o app compara trechos da música com a força das cenas escolhidas e sugere os 3 melhores (com o motivo). "Automático" usa o melhor.

**Não misturar lutas**
- O app agora separa cada episódio em **lutas** (trechos contínuos de ação) e, no modo **Focar na luta** (padrão), monta o vídeo numa luta só, em ordem. Se uma luta não tem cenas suficientes, junta a próxima mais forte. Você também pode marcar quais lutas usar. **Misturar cenas** volta ao comportamento antigo.
- Falas só entram se forem da luta escolhida.
- Limite: separa por ritmo e cortes, não reconhece personagens (isso pede um modelo de visão).

**Efeitos sonoros**
- O app gera efeitos de AMV por código (sem arquivos de terceiros, sem direitos autorais): **subida** até o drop, **impacto** exatamente no drop, **golpes** nas pancadas e **whoosh** nos cortes. São seletivos (espaçados, mais fortes primeiro), nunca ficam por cima de uma fala e entram na trilha "Efeitos". Ligar/desligar em "Efeitos sonoros".
- Conferido no vídeo exportado: a diferença entre a versão com e sem efeitos é silêncio até a subida, que cresce até o drop, e o impacto cai a ~25 ms do degrau de energia da música.

**Análise cena a cena com visão (IA)**
- Botão "Analisar cenas com IA" no Gerar meu AMV: manda quadros das cenas de luta (6 por chamada) a um modelo com visão (Claude, GPT-4o, ou llava/qwen2.5vl no Ollama) e descobre **quem aparece** e **se é luta**. Escolha os personagens e a montagem usa só cenas deles; cenas que não são luta saem dos golpes fortes. Mostra a estimativa de custo antes; retoma de onde parou; com modelo local nada sai do PC.

**Falas e áudio**
- Escolha de 0 a 4 falas intercaladas; a música abaixa sozinha em cada uma e volta depois.
- O aviso "2 faixas de áudio" é sobre o arquivo do anime (ex.: japonês + português), não sobre a música. O app usa a faixa **original (japonês)** por padrão, tanto na análise quanto na fala, e você pode trocar para a dublagem.

**Legendas**
- **Troca de idioma**: Traduzir (9 idiomas) usa o modelo de IA do Assistente (Ollama, Claude, OpenAI). O texto original fica guardado: dá para trocar de idioma de novo ou voltar ao original, e a exportação sai no idioma escolhido.

**Interface (achados reproduzindo o app num navegador com FFmpeg real)**
- O botão **Importar** do painel de mídia era empurrado para fora do painel e ficava atrás do preview (inclicável): agora é uma linha própria.
- A trilha **Efeitos** ficava escondida atrás de rolagem: a timeline agora abre com altura para todas as trilhas.
- O diálogo Gerar meu AMV agora tem 3 colunas (as opções novas ficavam abaixo da dobra).
- O `Dialog` não rouba mais o foco para o botão Fechar a cada atualização.
- O **Assistente** virou uma janela flutuante: arraste pelo cabeçalho, redimensione, minimize para uma bolinha. Não ocupa mais espaço e o painel de propriedades não some quando ele abre.

## 0.5.5

- Preview no formato certo: projeto vertical (ou quadrado) aparece inteiro na tela, sem cortar.
- Episódio horizontal em projeto vertical já entra **preenchendo** a tela (sem faixas pretas enormes). Nas propriedades do clipe há **Encaixar / Preencher**; com vários clipes selecionados (Ctrl+A) arruma todos de uma vez.
- Preview mais leve: reaproveita o vídeo entre os cortes do mesmo episódio (antes abria um por clipe).

## 0.5.4

Correção: a análise de episódios longos parava em 33% ("Analisando cenas e falas"). Agora o FFmpeg grava os dados num arquivo temporário em vez de mandar mais de 1 milhão de mensagens para a tela.

## 0.5.2

Correção: "Novo projeto" travava com "Esta tela encontrou um erro" (erro #185).

## 0.5.1

Correção: a tela podia travar com "Esta tela encontrou um erro" (erro #185) enquanto o app analisava músicas e episódios.

## 0.5.0

**Assistente** (botão no topo do projeto): peça em português, por exemplo "deixe os cortes mais rápidos", "coloque um grito antes do drop", "troque essa cena por uma mais forte", "clarão nas batidas" ou "analise meu AMV". Ele mostra a proposta item por item. Você escolhe o que entra, testa na timeline e aplica, e Ctrl+Z desfaz.
- Funciona sem internet com pedidos diretos.
- Para conversar livremente e pedir ideias de episódios, ligue um modelo na engrenagem: Ollama no seu PC (grátis), Claude, OpenAI ou outro compatível. A chave fica no cofre do Windows.

**Músicas** (ícone de nota na barra da esquerda): sua biblioteca de músicas.
- Adicione pastas inteiras. O app mede BPM, intensidade e drop de cada uma.
- Filtre, crie playlists, favorite, dê nota e marque a emoção.
- Compare curvas de energia e ouça pelo player do rodapé, que continua tocando em qualquer tela.
- **Recomendadas** sugere a melhor para cada tema (Motivação, Luta, Triste, Épico, Romântico, Letra) e explica o porquê. O Gerar meu AMV também sugere músicas da biblioteca.

**Legendas** (aba no painel da esquerda do editor):
- Importe .srt, .ass, .vtt ou .lrc. A letra .lrc já entra alinhada com a música.
- "Do episódio" encaixa as falas originais embaixo de cada cena.
- Dá para editar o texto, ajustar o tempo, trocar o estilo (Legenda, Destaque, Palavra, Letra) e exportar SRT/VTT/LRC.

## 0.4.0

**Gerar meu AMV**: escolha a música, os episódios e o estilo (Hype/Luta, Superação, Letra na tela, Discurso motivacional, Emocional), a intensidade e a duração. O app analisa a música (BPM, batidas, drop) e os episódios (cenas, movimento, falas e gritos, legendas embutidas) e monta o vídeo com cortes na batida, a cena mais forte no drop, uma fala marcante logo antes do drop com a música abaixando, efeitos e legendas. Tudo vira clipes normais e editáveis, cada um com o motivo da escolha. "Gerar outra versão" faz uma montagem diferente; a anterior fica guardada em Versões.
Abas Cenas e Falas mostram os melhores momentos de cada episódio para arrastar para a timeline.
Correções: travamento ao analisar mídia e erro com nomes de arquivo com acentos.

## 0.3.0

Exportar vídeo (MP4 H.264, H.265 ou MOV ProRes, até 4K) a partir dos arquivos originais. Efeitos: zoom, câmera tremendo, clarão, surgir/sumir no preto, desfoque, cor, separação RGB e vinheta. Transições: dissolver e passar pelo preto/branco. Textos com contorno, sombra e animação de entrada/saída (tecla T). Volume até +12 dB, escolha da faixa de áudio (japonês/português) e abaixar a música por keyframes.

## 0.2.0

Editor: timeline com trilhas de vídeo, áudio e legenda, preview sincronizado, arrastar mídia, mover, aparar, dividir (S), copiar, colar e duplicar, propriedades do clipe (tempo, velocidade, posição, escala, rotação, opacidade, volume e fades).

## 0.1.2

Quando algo dá errado, o app mostra o erro com um botão para copiar os detalhes, em vez de ficar com a tela vazia. Erros também ficam registrados no arquivo erros.log.

## 0.1.1

Atualização automática: o AMV Studio agora avisa quando há versão nova e se atualiza com um clique.

## 0.1.0

Primeira versão: projetos, importação de mídia com proxies, miniaturas e forma de onda, mídia ausente e relocalização, salvamento automático.
