import { Module } from "@nestjs/common";
import { DiskController } from "./disk.controller";
import { DiskService } from "./disk.service";
import { AuthModule } from "../auth/auth.module";
import { UploadService } from "./upload.service";

@Module({
    imports: [AuthModule],
    controllers: [DiskController],
    providers: [DiskService, UploadService]
})
export class DiskModule {}