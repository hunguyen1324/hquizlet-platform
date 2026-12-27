// Class service entrypoint.
// Wires config → database → repositories → services → HTTP handler → server.
package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/client"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/config"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/events"
	classhttp "github.com/hunguyen1324/hquizlet-platform/services/class/internal/http"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/middleware"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/repository"
	classservice "github.com/hunguyen1324/hquizlet-platform/services/class/internal/service"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
	"github.com/hunguyen1324/hquizlet-platform/services/class/migrations"
)

func main() {
	cfg := config.Load()

	db := openDatabase(cfg.DatabaseURL)
	defer db.Close()

	if err := migrations.Run(db); err != nil {
		log.Fatalf("migration failed: %v", err)
	}

	if err := authz.StartDailyMetrics(db, "class", `SELECT d::date AS day,'newClasses' AS name,(SELECT count(*) FROM classes WHERE created_at>=d AND created_at<d+interval '1 day') AS value FROM generate_series(current_date-179,current_date,interval '1 day') d`); err != nil {
		log.Fatal(err)
	}

	go events.RunCompletionConsumer(context.Background(), db, os.Getenv("NATS_URL"))
	// Repositories
	classRepo := repository.NewClassRepository(db)
	memberRepo := repository.NewMemberRepository(db)
	studySetRepo := repository.NewClassStudySetRepository(db)
	activityRepo := repository.NewActivityRepository(db)
	dashboardRepo := repository.NewDashboardRepository(db)
	adminRepo := repository.NewAdminRepository(db)

	// Internal clients
	studyClient := client.NewStudyClient(cfg.StudyServiceURL, cfg.ClassInternalToken)
	userClient := client.NewUserClient(cfg.AuthServiceURL, cfg.ClassInternalToken)

	// Services
	classSvc := classservice.NewClassService(classRepo, memberRepo)
	memberSvc := classservice.NewMemberService(classRepo, memberRepo)
	studySetSvc := classservice.NewClassStudySetService(classRepo, memberRepo, studySetRepo, studyClient)
	activitySvc := classservice.NewActivityService(activityRepo, studyClient)
	dashboardSvc := classservice.NewClassDashboardService(classRepo, memberRepo, studySetRepo, dashboardRepo, studyClient, userClient)
	adminSvc := classservice.NewClassAdminService(adminRepo)

	access := classservice.ConfigureClassAccess(db, classSvc, memberSvc, studySetSvc)
	dashboardSvc.WithClassAccess(access)

	// HTTP
	mux := http.NewServeMux()
	h := classhttp.New(classSvc, memberSvc, studySetSvc, activitySvc, db).WithDashboard(dashboardSvc).WithAdmin(adminSvc).WithClassAccess(access).WithUserDirectory(userClient)
	useGDrive := cfg.VideoStorageProvider == "gdrive" || (cfg.VideoStorageProvider == "" && cfg.VideoStorage.Host == "" && cfg.GDriveVideo.Enabled())
	useSFTP := cfg.VideoStorageProvider == "sftp" || (cfg.VideoStorageProvider == "" && cfg.VideoStorage.Host != "")
	if cfg.VideoStorageProvider != "" && cfg.VideoStorageProvider != "gdrive" && cfg.VideoStorageProvider != "sftp" {
		log.Fatalf("unknown VIDEO_STORAGE_PROVIDER=%q (must be gdrive or sftp)", cfg.VideoStorageProvider)
	}
	if useGDrive || useSFTP {
		var imageStore videostorage.Store
		var err error
		if useGDrive {
			driveImages, err := videostorage.NewDriveImages(cfg.GDriveManga)
			if err != nil {
				log.Fatalf("manga google drive storage: %v", err)
			}
			imageStore = driveImages
			if cfg.VideoStorage.Host != "" {
				if legacyImages, lerr := videostorage.NewImages(cfg.VideoStorage); lerr == nil {
					imageStore = videostorage.NewFallback(driveImages, legacyImages)
					log.Printf("[class] manga image storage: google drive folder=%s (with SFTP legacy read fallback)", cfg.GDriveManga.FolderID)
				} else {
					log.Printf("[class] warning: SFTP legacy manga fallback unavailable: %v", lerr)
					log.Printf("[class] manga image storage: google drive folder=%s", cfg.GDriveManga.FolderID)
				}
			} else {
				log.Printf("[class] manga image storage: google drive folder=%s", cfg.GDriveManga.FolderID)
			}
		} else {
			imageStore, err = videostorage.NewImages(cfg.VideoStorage)
			if err != nil {
				log.Fatalf("manga image storage: %v", err)
			}
		}
		h.ConfigureManga(imageStore)
		go h.RunMangaCleanup(context.Background())

		if len(cfg.VideoTicketSecret) < 32 || cfg.VideoMaxBytes < 1024*1024 || cfg.VideoMaxBytes > 2*1024*1024*1024 {
			log.Fatal("private videos require VIDEO_TICKET_SECRET >= 32 characters and VIDEO_MAX_UPLOAD_MB between 1 and 2048")
		}
		var videoStore videostorage.Store
		if useGDrive {
			driveVideos, err := videostorage.NewDrive(cfg.GDriveVideo, cfg.VideoStagingDir)
			if err != nil {
				log.Fatalf("video google drive storage: %v", err)
			}
			videoStore = driveVideos
			if cfg.VideoStorage.Host != "" {
				if legacyBase, lerr := videostorage.New(cfg.VideoStorage); lerr == nil {
					var legacyStore videostorage.Store = legacyBase
					if file := os.Getenv("VIDEO_HLS_NODES_FILE"); file != "" {
						if raw, rerr := os.ReadFile(file); rerr == nil {
							var nodes []videostorage.NodeConfig
							if jerr := json.Unmarshal(raw, &nodes); jerr == nil {
								if sharded, serr := videostorage.NewSharded(legacyBase, nodes); serr == nil {
									legacyStore = sharded
								}
							}
						}
					}
					videoStore = videostorage.NewFallback(driveVideos, legacyStore)
					log.Printf("[class] private video storage: google drive folder=%s (with SFTP legacy read fallback)", cfg.GDriveVideo.FolderID)
				} else {
					log.Printf("[class] warning: SFTP legacy video fallback unavailable: %v", lerr)
					log.Printf("[class] private video storage: google drive folder=%s", cfg.GDriveVideo.FolderID)
				}
			} else {
				log.Printf("[class] private video storage: google drive folder=%s", cfg.GDriveVideo.FolderID)
			}
		} else {
			store, err := videostorage.New(cfg.VideoStorage)
			if err != nil {
				log.Fatalf("video storage configuration: %v", err)
			}
			videoStore = store
			if file := os.Getenv("VIDEO_HLS_NODES_FILE"); file != "" {
				raw, err := os.ReadFile(file)
				if err != nil {
					log.Fatalf("read HLS nodes: %v", err)
				}
				var nodes []videostorage.NodeConfig
				if err := json.Unmarshal(raw, &nodes); err != nil {
					log.Fatalf("HLS nodes JSON: %v", err)
				}
				videoStore, err = videostorage.NewSharded(store, nodes)
				if err != nil {
					log.Fatalf("HLS shards: %v", err)
				}
			}
		}
		h.ConfigureVideos(videoStore, cfg.VideoTicketSecret, cfg.VideoMaxBytes)
		if secret := os.Getenv("VIDEO_HLS_MASTER_KEY"); secret != "" {
			if err := h.ConfigureHLS(secret); err != nil {
				log.Fatal(err)
			}
		}
		go h.RunVideoCleanup(context.Background())
		workerEnabled := strings.ToLower(strings.TrimSpace(os.Getenv("VIDEO_WORKER_ENABLED")))
		if workerEnabled == "" || workerEnabled == "true" || workerEnabled == "1" {
			go h.RunVideoProcessing(context.Background())
		} else {
			log.Printf("[class] local video processing disabled (VIDEO_WORKER_ENABLED=%s); external video-worker nodes will process jobs", workerEnabled)
		}
	}
	h.Register(mux)

	// All /v1 class resources require a user identity. Health remains public.
	handler := middleware.Chain(mux,
		middleware.RequestID,
		middleware.Logging,
		authz.VerifyIdentity(cfg.AuthServiceURL, func(r *http.Request) bool {
			return strings.HasPrefix(r.URL.Path, "/v1/") && r.URL.Path != "/v1/class-video-stream"
		}),
	)

	log.Printf("[class] listening on :%s", cfg.Port)
	if err := http.ListenAndServe(":"+cfg.Port, handler); err != nil {
		log.Fatal(err)
	}
}

func openDatabase(url string) *sql.DB {
	db, err := sql.Open("pgx", url)
	if err != nil {
		log.Fatal(err)
	}
	// Budget connections per replica so the services cannot exhaust PostgreSQL.
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(3)
	db.SetConnMaxIdleTime(5 * time.Minute)
	db.SetConnMaxLifetime(30 * time.Minute)
	ctx := context.Background()
	for attempt := 1; attempt <= 20; attempt++ {
		if err := db.PingContext(ctx); err == nil {
			log.Printf("[class] connected to database")
			return db
		}
		log.Printf("[class] waiting for postgres, attempt %d/20", attempt)
		time.Sleep(time.Second)
	}
	log.Fatal("[class] postgres is not reachable after 20 attempts")
	return db
}
