# RG Pet: foto leve na ficha pública

Status: proposta isolada para avaliação técnica. Não aplicada ao banco de produção, não integrada e não publicada no Netlify.

## O que muda

- O cadastro do tutor prepara e grava uma cópia JPEG da foto para a ficha do QR, com até 600 px na maior borda e até 100.000 bytes antes de Base64. O campo original continua intocado para RG, carteira, certidão e demais documentos.
- O identificador público, o vínculo e os caminhos atuais do QR continuam os mesmos. A leitura e as notificações mantêm o código da versão de referência, inclusive a alteração de 30 minutos que o Chico deixou preparada.
- A opção “Mostrar foto na ficha pública” permite ocultá-la sem retirar dos documentos. Na próxima abertura da ficha ou geração de prévia de compartilhamento, só deve aparecer a versão atual. Imagens já salvas por visitantes ou mantidas por serviços externos não podem ser apagadas pelo RG Pet.
- A função pública do banco tem a mesma assinatura e as mesmas permissões. Ela envia só a foto leve quando pronta, ou nenhuma foto quando ocultada. Para não derrubar fichas antigas, ainda usa a original nos cadastros sem cópia leve. Regravar a foto no cadastro novo prepara a miniatura. Um trabalho separado e autorizado de atualização dos cadastros antigos é necessário para estender a redução a todos; nenhum cadastro foi modificado nesta etapa.

## Validação isolada

O teste usa Chromium, Postgres em memória (PGlite) e um endereço fictício com todas as conexões externas bloqueadas. Não usa credenciais nem consulta o Supabase de produção. A notificação é simulada.

- O mesmo QR fictício abriu a ficha com a foto inicial, a substituída e, por fim, sem foto.
- Após ocultar na ficha, o banco de teste ainda tinha a foto original e o compartilhamento deixou de declarar a imagem.
- O teste também exercitou o acesso anônimo somente pela projeção pública, um cadastro legado, a substituição por um cliente antigo, a invalidação da miniatura desatualizada e o reaproveitamento de uma miniatura existente.
- Medição do corpo JSON da consulta pública, sem compressão de rede, em uma amostra fictícia: 1.330.662 bytes antes e 65.510 bytes depois, redução de 95,1%. Não é medição da franquia mensal ou do tráfego real. Guardar uma cópia pequena usa espaço adicional no banco, mas reduz a transferência em cada leitura que já tenha a cópia.

Para repetir localmente: disponibilize Playwright (testado em 1.62.1), Chromium, PGlite 0.3.10, Babel standalone 7.28.5 e React/React DOM 18.3.1 fora das dependências de produção. Aponte `RGPET_TEST_DEPS` para a pasta de teste com `node_modules` e `CHROMIUM_PATH` para o Chromium local, então execute `node scripts/test-foto-publica.mjs`. O empacotamento estático foi conferido com `node scripts/netlify-build.cjs`.

## Próxima etapa, sem executar agora

Chico deve revisar a diferença da branch e conferir se a versão da função pública no alvo ainda tem a mesma projeção. Aplique o SQL e publique o código primeiro em uma prévia isolada ligada a um banco com dados fictícios, nunca às contas e serviços de produção. Refaça troca/ocultação, QR antigo, documentos, compartilhamento e notificações no Netlify de teste e meça a transferência pela rede. Depois da aprovação do Dom: aplicar apenas a migração revisada antes da publicação do front, planejar as fotos legadas e validar a versão entregue ao cliente. Ao reverter só o front, manter a regra no banco que respeita as fotos já ocultadas; não restaurar a função antiga sem tratar essa preferência.
