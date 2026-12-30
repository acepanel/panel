package migration

import (
	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
)

func init() {
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260101-init",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(
				&biz.App{},
				&biz.Cache{},
				&biz.Cert{},
				&biz.CertAccount{},
				&biz.CertDNS{},
				&biz.Cron{},
				&biz.DatabaseServer{},
				&biz.DatabaseUser{},
				&biz.Setting{},
				&biz.SSH{},
				&biz.Task{},
				&biz.User{},
				&biz.UserToken{},
				&biz.WebHook{},
				&biz.Website{},
			)
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260110-add-project",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Project{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260120-add-backup",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.BackupStorage{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260216-add-cron-config",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Cron{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260218-add-scan-events",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.ScanEvent{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260226-add-user-passkeys",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.UserPasskey{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260228-update-user-passkeys",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.UserPasskey{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260406-add-cert-alias",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Cert{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260416-add-website-expire-at",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Website{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260720-add-tamper-rules",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.TamperRule{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260720-add-file-share",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.FileShare{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260720-update-task-fields",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Task{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260725-add-notify-and-alert",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.NotifyChannel{}, &biz.AlertRule{}, &biz.Alert{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260814-move-monitor",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable("monitors") {
				return nil
			}
			if err := tx.Migrator().DropTable("monitors"); err != nil {
				return err
			}
			return vacuumDB(tx)
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260814-remove-main-scan-events",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable("scan_events") {
				return nil
			}
			return tx.Migrator().DropTable("scan_events")
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20260815-cert-multi-websites",
		Migrate: func(tx *gorm.DB) error {
			if err := tx.AutoMigrate(&biz.Cert{}, &biz.Website{}); err != nil {
				return err
			}

			// 证书与网站的关系反转到网站表，取最早的一张
			if tx.Migrator().HasColumn(&biz.Cert{}, "website_id") {
				if err := tx.Exec(`UPDATE websites SET cert_id = (
					SELECT MIN(certs.id) FROM certs WHERE certs.website_id = websites.id
				) WHERE EXISTS (SELECT 1 FROM certs WHERE certs.website_id = websites.id)`).Error; err != nil {
					return err
				}
				if err := tx.Migrator().DropColumn(&biz.Cert{}, "website_id"); err != nil {
					return err
				}
			}

			return nil
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261025-add-website-project",
		Migrate: func(tx *gorm.DB) error {
			if err := tx.AutoMigrate(&biz.Website{}); err != nil {
				return err
			}

			// 按同名约定为反代网站补上项目关联
			return tx.Exec(`UPDATE websites SET project_id = (
				SELECT projects.id FROM projects WHERE projects.name = websites.name
			) WHERE type = 'proxy' AND EXISTS (SELECT 1 FROM projects WHERE projects.name = websites.name)`).Error
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261028-user-hard-delete",
		Migrate: func(tx *gorm.DB) error {
			// 清除软删除残留，避免占用唯一用户名
			for _, table := range []string{"users", "user_passkeys"} {
				if !tx.Migrator().HasColumn(table, "deleted_at") {
					continue
				}
				if err := tx.Exec("DELETE FROM `" + table + "` WHERE deleted_at IS NOT NULL").Error; err != nil {
					return err
				}
				if err := tx.Exec("DROP INDEX IF EXISTS `idx_" + table + "_deleted_at`").Error; err != nil {
					return err
				}
				if err := tx.Migrator().DropColumn(table, "deleted_at"); err != nil {
					return err
				}
			}

			// 清理已删除用户残留的令牌和通行密钥
			for _, model := range []any{&biz.UserToken{}, &biz.UserPasskey{}} {
				if err := tx.Where("user_id NOT IN (SELECT id FROM users)").Delete(model).Error; err != nil {
					return err
				}
			}

			return nil
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261108-add-file-favorite",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.FileFavorite{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261116-add-cert-path",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.Cert{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261124-add-firewall-subscription",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.FirewallSubscription{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261126-add-user-session",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.UserSession{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261126-drop-sessions",
		Migrate: func(tx *gorm.DB) error {
			return tx.Migrator().DropTable("sessions")
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261204-raise-cert-key-types",
		Migrate: func(tx *gorm.DB) error {
			// P-256 与 RSA 2048 已停用，续签时更换密钥
			if err := tx.Exec("UPDATE certs SET type = 'P384' WHERE type = 'P256'").Error; err != nil {
				return err
			}
			return tx.Exec("UPDATE certs SET type = '3072' WHERE type = '2048'").Error
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID:      "20261210-normalize-database-users",
		Migrate: normalizeDatabaseUsers,
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261226-add-daily-summaries",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.DailySummary{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261230-add-database-server-tls-options",
		Migrate: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&biz.DatabaseServer{})
		},
	})
	Migrations = append(Migrations, &gormigrate.Migration{
		ID: "20261230-clear-user-sessions",
		Migrate: func(tx *gorm.DB) error {
			// 旧会话的 Cookie 可能经明文 HTTP 传输过
			return tx.Exec("DELETE FROM user_sessions").Error
		},
	})
}

// normalizeDatabaseUsers 合并重复的用户记录
func normalizeDatabaseUsers(tx *gorm.DB) error {
	// 面板库为单连接，事务内只能用回调传入的 tx
	err := tx.Transaction(func(tx *gorm.DB) error {
		// 只有 MySQL 账号带 host，空 host 等同于 %
		if err := tx.Exec("UPDATE database_users SET host = '' WHERE host <> '' AND server_id NOT IN (SELECT id FROM database_servers WHERE type = 'mysql')").Error; err != nil {
			return err
		}
		if err := tx.Exec("UPDATE database_users SET host = '%' WHERE host = '' AND server_id IN (SELECT id FROM database_servers WHERE type = 'mysql')").Error; err != nil {
			return err
		}

		// 密码为密文，需经模型解密才能判断是否为空
		var users []*biz.DatabaseUser
		if err := tx.Order("id").Find(&users).Error; err != nil {
			return err
		}
		type account struct {
			serverID uint
			username string
			host     string
		}
		groups := lo.GroupBy(users, func(user *biz.DatabaseUser) account {
			return account{serverID: user.ServerID, username: user.Username, host: user.Host}
		})
		var duplicates []uint
		for _, group := range groups {
			// 优先保留有密码且 id 最小的记录
			keep := lo.FindOrElse(group, group[0], func(user *biz.DatabaseUser) bool { return user.Password != "" })
			for _, user := range group {
				if user != keep {
					duplicates = append(duplicates, user.ID)
				}
			}
		}
		if len(duplicates) == 0 {
			return nil
		}
		return tx.Delete(&biz.DatabaseUser{}, duplicates).Error
	})
	if err != nil {
		return err
	}

	// 需先合并重复记录再建唯一索引
	return tx.AutoMigrate(&biz.DatabaseUser{})
}
