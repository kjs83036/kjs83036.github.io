# 드라이브에서 자동 발행하기

드라이브의 **발행 폴더**에 글을 넣어 두면, 매일 오전 9시(한국 시간) 배포 때 발행일이 된 글을 `main`에 커밋하고 사이트에 올립니다. PR과 병합은 필요 없습니다.

**발행 폴더에 넣는 것이 곧 발행 승인입니다.** 확인이 끝나지 않은 초안은 넣지 않습니다.

## 폴더 모양

```text
발행 폴더/
└─ blog_2026-12-25_utf-8/        폴더 이름은 자유, 없어도 됨
   ├─ 2026-12-25-utf-8.md
   └─ utf-8-bytes.svg            글 옆이나 그 옆 images 폴더
```

- 글 이름은 `YYYY-MM-DD-영문이름.md`이고, 이름의 날짜와 `publishDate`가 같아야 합니다. Google 문서가 아니라 `.md` 파일이어야 합니다.
- 본문에서 그림은 `./images/파일이름`으로 적습니다.
- 발행일이 지난 글도 아직 올라가지 않았으면 다음 실행 때 올라갑니다.

## 동작

- 발행일 전인 글은 내려받지 않습니다. 공개 저장소와 로그에도 나오지 않습니다.
- 글을 하나씩 실제로 빌드해 봅니다. 실패한 글만 건너뛰고 나머지는 발행합니다.
- 발행된 글은 저장소에 남습니다. 드라이브에서 지우거나 고쳐도 사이트는 바뀌지 않습니다. 고치거나 내리려면 저장소의 파일을 고치거나 지웁니다. 내릴 때는 드라이브 파일도 먼저 치워야 다시 올라가지 않습니다.
- 드라이브 연결이 실패해도 저장소에 있는 글은 평소처럼 배포합니다.
- 건너뛴 글이나 연결 실패가 있으면 Actions 실행이 실패로 표시되고, 이유가 로그에 한 줄로 남습니다.

## 처음 한 번 설정

GitHub Actions가 실행될 때마다 구글이 짧은 시간만 쓰는 읽기 권한을 내줍니다([Workload Identity Federation](https://github.com/google-github-actions/auth)). 저장해 둘 키가 없고, 이 저장소의 `main`에서 실행할 때만 권한을 받습니다.

1. [Google Cloud Shell](https://shell.cloud.google.com/)을 열어 아래를 그대로 붙여 넣습니다. 끝에 값 두 개가 나옵니다.

   ```bash
   (
   set -e
   PROJECT_ID="dev-blog-$(date +%s)"
   REPO_ID="1503967655" # kjs83036/kjs83036.github.io
   gcloud projects create "$PROJECT_ID" --name="dev-blog"
   gcloud services enable drive.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT_ID"
   gcloud iam service-accounts create blog-reader --project="$PROJECT_ID"
   gcloud iam workload-identity-pools create github --project="$PROJECT_ID" --location=global
   gcloud iam workload-identity-pools providers create-oidc blog --project="$PROJECT_ID" --location=global \
     --workload-identity-pool=github \
     --issuer-uri="https://token.actions.githubusercontent.com" \
     --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
     --attribute-condition="assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/main'"
   POOL="projects/$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')/locations/global/workloadIdentityPools/github"
   EMAIL="blog-reader@$PROJECT_ID.iam.gserviceaccount.com"
   gcloud iam service-accounts add-iam-policy-binding "$EMAIL" --project="$PROJECT_ID" \
     --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/$POOL/attribute.repository_id/$REPO_ID"
   echo
   echo "GOOGLE_SERVICE_ACCOUNT = $EMAIL"
   echo "GOOGLE_PROVIDER        = $POOL/providers/blog"
   )
   ```

2. 드라이브에 발행 폴더를 새로 만들고, `GOOGLE_SERVICE_ACCOUNT` 주소에 **뷰어**로 공유합니다. 다른 폴더는 공유하지 않습니다.
3. 저장소의 Settings > Secrets and variables > Actions > **Variables**에 세 값을 추가합니다. 비밀값이 아니므로 Secrets가 아니라 Variables에 넣습니다.

   | 이름 | 값 |
   |---|---|
   | `GOOGLE_SERVICE_ACCOUNT` | 1번에서 나온 주소 |
   | `GOOGLE_PROVIDER` | 1번에서 나온 `projects/...` 값 |
   | `DRIVE_FOLDER_ID` | 발행 폴더 주소에서 `folders/` 뒤의 값 |

4. Actions > Deploy to GitHub Pages > **Run workflow**로 한 번 실행해 `import`가 초록색인지 봅니다.

멈추려면 `DRIVE_FOLDER_ID` 변수를 지웁니다. 그러면 가져오기만 건너뛰고 배포는 그대로 됩니다.
