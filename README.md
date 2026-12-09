<div align="center">
  <img src="assets/logo.svg" alt="Logo do Tarja" width="310" />
  <h3>Mostre o necessário. Proteja o restante.</h3>
  <p>Redação real de PDFs, com prévia, busca e conferência do arquivo exportado.</p>
  <p><img src="https://img.shields.io/badge/versão-0.1.0-E9FF6A?style=flat-square" alt="versão 0.1.0" /> <img src="https://img.shields.io/badge/Python-FastAPI-242923?style=flat-square" alt="Python FastAPI" /> <img src="https://img.shields.io/badge/React-TypeScript-242923?style=flat-square" alt="React TypeScript" /> <img src="https://img.shields.io/badge/licença-AGPL--3.0-242923?style=flat-square" alt="licença AGPL 3.0" /></p>
</div>

---

## Uma tarja que realmente remove conteúdo

O **Tarja** permite procurar texto no PDF inteiro ou desenhar uma área sobre a página. Ao exportar, aplica a remoção ao conteúdo do PDF, substitui os pixels de imagens afetadas, salva com limpeza de objetos não utilizados e **abre novamente o PDF gerado** para conferir os termos buscados e o texto nas áreas marcadas.

Uma caixa preta desenhada por cima pode deixar o conteúdo original acessível. O Tarja usa as operações de redação do [PyMuPDF](https://pymupdf.readthedocs.io/en/latest/classes/page/redaction.html) e não libera o arquivo quando a conferência de texto falha.

<div align="center"><img src="assets/demo.gif" alt="Demonstração ilustrada da importação, marcação e exportação do PDF" width="900" /></div>

### Sua bancada de privacidade

<div align="center"><img src="assets/studio.png" alt="Prévia ilustrada do estúdio Tarja com uma área marcada" width="900" /></div>

| Etapa | O que acontece |
|:--|:--|
| **01 · Importar** | PDF local de até 20 MB e 100 páginas; a prévia mostra uma página por vez. |
| **02 · Marcar** | Busque um termo em todas as páginas ou desenhe retângulos manualmente; até 500 áreas. |
| **03 · Limpar** | O PDF exportado recebe a redação; opcionalmente, remove metadados e conteúdo auxiliar. |
| **04 · Conferir** | O arquivo salvo é reaberto e verificado; o download ocorre apenas quando a checagem passa. |

<div align="center"><img src="assets/result.png" alt="Prévia ilustrada de uma exportação conferida" width="900" /></div>

> As imagens e o GIF acima são **ilustrações da interface**. Eles não substituem a revisão visual de um PDF real após a exportação.

## Experimente localmente

**Requisitos:** Python 3.11+ e Node.js 20+.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn tarja.api:app --host 127.0.0.1 --port 8000
```

Em outro terminal:

```bash
cd web
npm ci
npm run dev
```

Abra **http://127.0.0.1:5173**. Importe [`examples/exemplo.pdf`](examples/exemplo.pdf), procure `COR-VERDE`, selecione as ocorrências e clique em **Aplicar e baixar PDF**. No Windows, ative o ambiente virtual com `.venv\Scripts\activate`. A URL da API pode ser ajustada com `VITE_API_URL`.

## Como o arquivo é tratado

```mermaid
flowchart LR
    A[PDF original] --> B[Busca e áreas]
    B --> C[Remoção de conteúdo]
    C --> D[Salvar e reabrir]
    D --> E[Conferência]
    E --> F[PDF exportado]
```

- **Privacidade:** a aplicação roda em `127.0.0.1`. Os PDFs ficam em memória durante a sessão, expiram em 30 minutos e são apagados ao reiniciar a API. O download é de uso único. Nenhum serviço de nuvem é necessário.
- **Limpeza opcional:** remove campos usuais de metadados, metadados XML, anexos, JavaScript, texto oculto, miniaturas e links; redefine campos de formulário. Pode alterar recursos auxiliares do documento, por isso confira também sua funcionalidade depois.
- **Limites da v0.1:** PDFs com senha ou páginas giradas são recusados. A busca funciona em **texto extraível**; não há OCR. Em páginas digitalizadas, marque visualmente a área da imagem.
- **Conferência:** procura os termos inseridos e palavras extraíveis nas áreas marcadas do arquivo salvo. Ela não garante detectar dados em imagens fora das áreas, conteúdo que não seja extraível como texto ou informação esquecida em outra página. Faça sempre uma revisão visual antes de compartilhar.

### API local

| Rota | Função |
|:--|:--|
| `POST /api/documents` | Importa PDF por multipart (`file`). |
| `GET /api/documents/{id}/pages/{n}` | Gera a prévia PNG de uma página. |
| `POST /api/documents/{id}/search` | Busca termo e devolve áreas normalizadas. |
| `POST /api/documents/{id}/redact` | Aplica e confere as marcações; cria o download. |
| `GET /api/exports/{id}` | Entrega uma vez o PDF conferido. |

## Testes

```bash
pip install -e '.[test]'
pytest -q
cd web && npm ci && npm run build
```

Os testes cobrem remoção de texto, pixels de imagem, metadados, áreas inválidas, documento girado e o fluxo HTTP de exportação.

## Licença

O projeto é distribuído sob **AGPL-3.0-only** ([texto da licença](LICENSE)). PyMuPDF/MuPDF oferece uso sob AGPL ou licença comercial; leia as [condições do fornecedor](https://pymupdf.readthedocs.io/en/latest/about.html#license-and-copyright) se pretender distribuir ou integrar o aplicativo em outro produto.

<div align="center"><sub>Tarja v0.1.0 · feito por <a href="https://github.com/allyxzs">allyxzs</a></sub></div>
